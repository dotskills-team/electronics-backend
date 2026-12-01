import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from 'src/generated/phase-1-prisma/client';
import { WarrantyType } from 'src/generated/phase-1-prisma/enums';
import { PrismaService } from '../../../prisma/prisma.service';
import type { CompanyContext } from '../../../common/types/company-context.type';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.type';
import {
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
  CheckBinCodeQueryDto,
  ProductBinLocationInputDto,
  ProductUnitInputDto,
} from './dto/product.dto';
import { binCodeFormatMessage, parseBinCode } from './bin-code.util';

export const PRODUCT_SELECT = {
  id: true,
  sku: true,
  barcode: true,
  name: true,
  imageUrl: true,
  categoryId: true,
  baseUnitId: true,
  costPrice: true,
  salePrice: true,
  wholesalePrice: true,
  reorderLevel: true,
  sellByWeight: true,
  hasVariants: true,
  warrantyType: true,
  warrantyMonths: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  // The product's own units (rate + prices). Sent with every product, so the
  // POS and purchase screens can offer and price them without another call.
  productUnits: {
    select: {
      unitId: true,
      conversionFactor: true,
      salePrice: true,
      wholesalePrice: true,
      unit: { select: { name: true, code: true } },
    },
    orderBy: { conversionFactor: 'asc' },
  },
} satisfies Prisma.ProductSelect;

/**
 * Warranty is "on" only when months > 0; otherwise both columns are stored
 * null so there is exactly one representation of "no warranty". Months > 0
 * with no type defaults to WARRANTY.
 */
function normalizeWarranty(
  months: number | null | undefined,
  type: WarrantyType | null | undefined,
): { warrantyMonths: number | null; warrantyType: WarrantyType | null } {
  if (!months || months <= 0)
    return { warrantyMonths: null, warrantyType: null };
  return {
    warrantyMonths: months,
    warrantyType: type ?? WarrantyType.WARRANTY,
  };
}

/** Mirrors `ProductVariantService`'s own `VARIANT_SELECT` exactly — kept as a separate local copy rather than a cross-service import, since this is the only variant read `ProductService` ever does. */
const VARIANT_SELECT = {
  id: true,
  productId: true,
  sku: true,
  barcode: true,
  costPrice: true,
  salePrice: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  attributeValues: {
    select: {
      attributeValue: {
        select: {
          id: true,
          value: true,
          attribute: { select: { id: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.ProductVariantSelect;

@Injectable()
export class ProductService {
  constructor(private readonly prisma: PrismaService) {}

  async list(context: CompanyContext, query: ListProductsQueryDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;
    const where: Prisma.ProductWhereInput = {
      tenantId: context.tenantId,
      companyId: context.companyId,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { sku: { contains: query.search } },
              { barcode: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [products, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: PRODUCT_SELECT,
        orderBy: { createdAt: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      success: true,
      data: query.binLocationId
        ? await this.withBinCodes(context, products, query.binLocationId)
        : products,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Adds `binCode` (this branch's shelf code, or null) to each product — one indexed query. */
  private async withBinCodes<T extends { id: string }>(
    context: CompanyContext,
    products: T[],
    locationId: string,
  ): Promise<(T & { binCode: string | null })[]> {
    if (products.length === 0) return [];
    const bins = await this.prisma.productBinLocation.findMany({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        locationId,
        productId: { in: products.map((p) => p.id) },
      },
      select: { productId: true, binCode: true },
    });
    const byProduct = new Map(bins.map((b) => [b.productId, b.binCode]));
    return products.map((p) => ({
      ...p,
      binCode: byProduct.get(p.id) ?? null,
    }));
  }

  /**
   * POS barcode-scan lookup — an EXACT match only (never the fuzzy
   * `search` used by manual typing), checked against `Product.barcode`
   * first and `ProductVariant.barcode` second (a variant-tracked product
   * can carry its own distinct barcode per variant, e.g. one per T-Shirt
   * size/color). Both checks are `tenantId+companyId+barcode` equality —
   * exactly the columns the database already backs with a unique index via
   * each model's own `@@unique([tenantId, companyId, barcode])`, so this
   * is a genuine indexed point lookup, not a table scan.
   *
   * Deliberately does NOT filter by status — an INACTIVE match is still
   * returned (with its real status) so the caller can show a specific
   * "this product is inactive" message instead of conflating it with
   * "no such barcode". Returns `data: null` (200, not 404) when nothing
   * matches at all — a scanned code not belonging to any product is an
   * expected, routine outcome of scanning, not a server error.
   */
  async findByBarcode(context: CompanyContext, code: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        barcode: code,
      },
      select: PRODUCT_SELECT,
    });
    if (product) {
      return { success: true, data: { product, variant: null } };
    }

    const variant = await this.prisma.productVariant.findFirst({
      where: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        barcode: code,
      },
      select: VARIANT_SELECT,
    });
    if (variant) {
      const parentProduct = await this.prisma.product.findFirst({
        where: {
          id: variant.productId,
          tenantId: context.tenantId,
          companyId: context.companyId,
        },
        select: PRODUCT_SELECT,
      });
      // The variant's own tenant/company scoping already guarantees its
      // parent Product belongs here too (both written in the same
      // transaction, never re-parented) — this null-check is just
      // defensive, not a real expected path.
      if (parentProduct) {
        return { success: true, data: { product: parentProduct, variant } };
      }
    }

    return { success: true, data: null };
  }

  async findOne(context: CompanyContext, id: string) {
    const product = await this.requireProduct(context, id);
    return {
      success: true,
      data: { ...product, binLocations: await this.binLocationsOf(id) },
    };
  }

  /**
   * Live check for the product form: is the code valid, what is its
   * canonical form, and which other products already sit in that bin at
   * this branch (sharing is allowed; the form shows a warning).
   */
  async checkBinCode(context: CompanyContext, query: CheckBinCodeQueryDto) {
    await this.requireLocationsInScope(context, [query.locationId]);
    const parsed = parseBinCode(query.code);
    if (!parsed) {
      return {
        success: true,
        data: { valid: false, message: binCodeFormatMessage(query.code) },
      };
    }
    const where: Prisma.ProductBinLocationWhereInput = {
      tenantId: context.tenantId,
      companyId: context.companyId,
      locationId: query.locationId,
      binCode: parsed.code,
      ...(query.excludeProductId
        ? { productId: { not: query.excludeProductId } }
        : {}),
    };
    const [occupants, occupiedCount] = await Promise.all([
      this.prisma.productBinLocation.findMany({
        where,
        select: { product: { select: { id: true, name: true, sku: true } } },
        orderBy: { createdAt: 'asc' },
        take: 5,
      }),
      this.prisma.productBinLocation.count({ where }),
    ]);
    return {
      success: true,
      data: {
        valid: true,
        code: parsed.code,
        rack: parsed.rack,
        shelf: parsed.shelf,
        bin: parsed.bin,
        occupiedBy: occupants.map((o) => o.product),
        occupiedCount,
      },
    };
  }

  async create(
    context: CompanyContext,
    dto: CreateProductDto,
    actor: AuthenticatedUser,
  ) {
    await this.requireUnitInScope(context, dto.baseUnitId);
    if (dto.categoryId)
      await this.requireCategoryInScope(context, dto.categoryId);
    const bins = await this.resolveBinLocations(context, dto.binLocations);
    const units = await this.resolveProductUnits(
      context,
      dto.units,
      dto.baseUnitId,
    );

    try {
      const product = await this.prisma.$transaction(async (tx) => {
        const created = await tx.product.create({
          data: {
            tenantId: context.tenantId,
            companyId: context.companyId,
            sku: dto.sku.trim(),
            barcode: dto.barcode?.trim() || undefined,
            name: dto.name.trim(),
            categoryId: dto.categoryId,
            baseUnitId: dto.baseUnitId,
            costPrice: dto.costPrice,
            salePrice: dto.salePrice,
            wholesalePrice: dto.wholesalePrice ?? null,
            reorderLevel: dto.reorderLevel,
            sellByWeight: dto.sellByWeight ?? false,
            ...normalizeWarranty(dto.warrantyMonths, dto.warrantyType),
          },
          select: PRODUCT_SELECT,
        });
        await this.applyBinLocations(tx, context, created.id, bins);
        if (units)
          await this.replaceProductUnits(tx, context, created.id, units);
        await this.createAudit(
          tx,
          context,
          actor.userId,
          'PRODUCT_CREATED',
          created.id,
          null,
          bins.length > 0 ? { ...created, binLocations: bins } : created,
        );
        // Re-read so the response carries the units just written.
        return units
          ? tx.product.findUniqueOrThrow({
              where: { id: created.id },
              select: PRODUCT_SELECT,
            })
          : created;
      });
      return {
        success: true,
        data: await this.withBinInfo(context, product, bins),
      };
    } catch (error) {
      this.throwKnownConflict(
        error,
        'A product with this SKU or barcode already exists in this company',
      );
      throw error;
    }
  }

  async update(
    context: CompanyContext,
    id: string,
    dto: UpdateProductDto,
    actor: AuthenticatedUser,
  ) {
    const before = await this.requireProduct(context, id);
    if (dto.baseUnitId !== undefined)
      await this.requireUnitInScope(context, dto.baseUnitId);
    if (dto.categoryId !== undefined && dto.categoryId)
      await this.requireCategoryInScope(context, dto.categoryId);
    const bins = await this.resolveBinLocations(context, dto.binLocations);
    const units = await this.resolveProductUnits(
      context,
      dto.units,
      dto.baseUnitId ?? before.baseUnitId,
    );
    if (
      !units &&
      dto.baseUnitId !== undefined &&
      dto.baseUnitId !== before.baseUnitId &&
      before.productUnits.length > 0
    ) {
      // Its units are counted in the old base unit ("Packet = 100 Piece").
      throw new BadRequestException(
        'Changing the base unit of a product that has its own units: send its units too, with rates in the new base unit',
      );
    }

    try {
      const product = await this.prisma.$transaction(async (tx) => {
        if (units) await this.replaceProductUnits(tx, context, id, units);
        const updated = await tx.product.update({
          where: { id },
          data: {
            ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
            ...(dto.categoryId !== undefined
              ? { categoryId: dto.categoryId || null }
              : {}),
            ...(dto.baseUnitId !== undefined
              ? { baseUnitId: dto.baseUnitId }
              : {}),
            ...(dto.barcode !== undefined
              ? { barcode: dto.barcode.trim() || null }
              : {}),
            ...(dto.costPrice !== undefined
              ? { costPrice: dto.costPrice }
              : {}),
            ...(dto.salePrice !== undefined
              ? { salePrice: dto.salePrice }
              : {}),
            ...(dto.wholesalePrice !== undefined
              ? { wholesalePrice: dto.wholesalePrice }
              : {}),
            ...(dto.reorderLevel !== undefined
              ? { reorderLevel: dto.reorderLevel }
              : {}),
            ...(dto.sellByWeight !== undefined
              ? { sellByWeight: dto.sellByWeight }
              : {}),
            // Warranty is only touched when the request mentions either
            // field; omitting both leaves the product's warranty as-is.
            ...(dto.warrantyMonths !== undefined ||
            dto.warrantyType !== undefined
              ? normalizeWarranty(
                  dto.warrantyMonths !== undefined
                    ? dto.warrantyMonths
                    : before.warrantyMonths,
                  dto.warrantyType !== undefined
                    ? dto.warrantyType
                    : before.warrantyType,
                )
              : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
          },
          select: PRODUCT_SELECT,
        });
        await this.applyBinLocations(tx, context, updated.id, bins);
        await this.createAudit(
          tx,
          context,
          actor.userId,
          'PRODUCT_UPDATED',
          updated.id,
          before,
          bins.length > 0 ? { ...updated, binLocations: bins } : updated,
        );
        return updated;
      });
      return {
        success: true,
        data: await this.withBinInfo(context, product, bins),
      };
    } catch (error) {
      this.throwKnownConflict(
        error,
        'A product with this SKU or barcode already exists in this company',
      );
      throw error;
    }
  }

  /**
   * Validates the shelf codes of a create/update request BEFORE anything is
   * written: every branch must belong to this company, no branch may appear
   * twice, and every non-empty code must follow RACK-SHELF-BIN. Codes come
   * back in canonical form; `null` means "remove this branch's code".
   */
  private async resolveBinLocations(
    context: CompanyContext,
    inputs: ProductBinLocationInputDto[] | undefined,
  ): Promise<{ locationId: string; binCode: string | null }[]> {
    if (!inputs || inputs.length === 0) return [];
    const ids = inputs.map((i) => i.locationId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException(
        'binLocations lists the same branch more than once',
      );
    }
    const locations = await this.requireLocationsInScope(context, ids);
    const problems: string[] = [];
    const resolved = inputs.map((input) => {
      const text = input.binCode?.trim() ?? '';
      if (!text) return { locationId: input.locationId, binCode: null };
      const parsed = parseBinCode(text);
      if (!parsed) {
        problems.push(
          `${locations.get(input.locationId)}: ${binCodeFormatMessage(text)}`,
        );
        return { locationId: input.locationId, binCode: null };
      }
      return { locationId: input.locationId, binCode: parsed.code };
    });
    if (problems.length > 0) throw new BadRequestException(problems);
    return resolved;
  }

  private async applyBinLocations(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
    productId: string,
    bins: { locationId: string; binCode: string | null }[],
  ) {
    for (const { locationId, binCode } of bins) {
      if (binCode === null) {
        await tx.productBinLocation.deleteMany({
          where: { productId, locationId },
        });
        continue;
      }
      await tx.productBinLocation.upsert({
        where: { productId_locationId: { productId, locationId } },
        create: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          productId,
          locationId,
          binCode,
        },
        update: { binCode },
      });
    }
  }

  private binLocationsOf(productId: string) {
    return this.prisma.productBinLocation.findMany({
      where: { productId },
      select: { locationId: true, binCode: true },
      orderBy: { binCode: 'asc' },
    });
  }

  /**
   * The saved product plus its shelf codes, and `binWarnings`: for each code
   * just set, the other products already in that bin at that branch.
   */
  private async withBinInfo<T extends { id: string }>(
    context: CompanyContext,
    product: T,
    bins: { locationId: string; binCode: string | null }[],
  ) {
    const binWarnings: {
      locationId: string;
      binCode: string;
      sharedWith: { id: string; name: string; sku: string }[];
    }[] = [];
    for (const { locationId, binCode } of bins) {
      if (!binCode) continue;
      const others = await this.prisma.productBinLocation.findMany({
        where: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          locationId,
          binCode,
          productId: { not: product.id },
        },
        select: { product: { select: { id: true, name: true, sku: true } } },
        orderBy: { createdAt: 'asc' },
        take: 5,
      });
      if (others.length > 0) {
        binWarnings.push({
          locationId,
          binCode,
          sharedWith: others.map((o) => o.product),
        });
      }
    }
    return {
      ...product,
      binLocations: await this.binLocationsOf(product.id),
      binWarnings,
    };
  }

  /**
   * Validates a product's unit list before anything is written: every unit
   * belongs to this company, none is the base unit itself, none appears
   * twice. `undefined` = the request didn't touch the units.
   */
  private async resolveProductUnits(
    context: CompanyContext,
    inputs: ProductUnitInputDto[] | undefined,
    baseUnitId: string,
  ) {
    if (inputs === undefined) return undefined;
    const ids = inputs.map((u) => u.unitId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('units lists the same unit more than once');
    }
    if (ids.includes(baseUnitId)) {
      throw new BadRequestException(
        "units must not include the product's base unit — it is always 1",
      );
    }
    if (ids.length > 0) {
      const found = await this.prisma.unit.count({
        where: {
          id: { in: ids },
          tenantId: context.tenantId,
          companyId: context.companyId,
        },
      });
      if (found !== ids.length) {
        throw new BadRequestException(
          'A unit in units does not belong to this company',
        );
      }
    }
    return inputs;
  }

  /** Makes the product's unit list exactly `units` (others are removed). */
  private async replaceProductUnits(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
    productId: string,
    units: ProductUnitInputDto[],
  ) {
    await tx.productUnit.deleteMany({
      where: { productId, unitId: { notIn: units.map((u) => u.unitId) } },
    });
    for (const u of units) {
      const data = {
        conversionFactor: u.conversionFactor,
        salePrice: u.salePrice ?? null,
        wholesalePrice: u.wholesalePrice ?? null,
      };
      await tx.productUnit.upsert({
        where: { productId_unitId: { productId, unitId: u.unitId } },
        create: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          productId,
          unitId: u.unitId,
          ...data,
        },
        update: data,
      });
    }
  }

  /** Branch id -> name, for ids that all belong to this company (400 otherwise). */
  private async requireLocationsInScope(
    context: CompanyContext,
    ids: string[],
  ): Promise<Map<string, string>> {
    const locations = await this.prisma.location.findMany({
      where: {
        id: { in: ids },
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true, name: true },
    });
    if (locations.length !== new Set(ids).size) {
      throw new BadRequestException(
        'A branch in binLocations does not belong to this company',
      );
    }
    return new Map(locations.map((l) => [l.id, l.name]));
  }

  private async requireProduct(context: CompanyContext, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId: context.tenantId, companyId: context.companyId },
      select: PRODUCT_SELECT,
    });
    if (!product) throw new NotFoundException('Product was not found');
    return product;
  }

  private async requireUnitInScope(context: CompanyContext, unitId: string) {
    const unit = await this.prisma.unit.findFirst({
      where: {
        id: unitId,
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true },
    });
    if (!unit)
      throw new BadRequestException(
        'baseUnitId does not refer to a unit in this company',
      );
  }

  private async requireCategoryInScope(
    context: CompanyContext,
    categoryId: string,
  ) {
    const category = await this.prisma.category.findFirst({
      where: {
        id: categoryId,
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { id: true },
    });
    if (!category)
      throw new BadRequestException(
        'categoryId does not refer to a category in this company',
      );
  }

  private createAudit(
    tx: Prisma.TransactionClient,
    context: CompanyContext,
    actorUserId: string,
    action: string,
    entityId: string,
    beforeData: unknown,
    afterData: unknown,
  ) {
    return tx.auditLog.create({
      data: {
        tenantId: context.tenantId,
        companyId: context.companyId,
        actorUserId,
        actorType: 'COMPANY_MEMBER',
        action,
        entityType: 'Product',
        entityId,
        ...(beforeData === null ? {} : { beforeData: beforeData }),
        ...(afterData === null ? {} : { afterData: afterData }),
      },
    });
  }

  private throwKnownConflict(error: unknown, message: string): never | void {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(message);
    }
  }
}
