import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import type { CompanyContext } from '../../../common/types/company-context.type';
import type { AuthenticatedUser } from '../../../common/types/authenticated-user.type';
import { PRODUCT_SELECT } from './product.service';

export const PRODUCT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

const CONTENT_TYPE_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

const KEY_PREFIX = 'product-images/';

/** A product has one main image. The file lives in cloud storage; the row only keeps its URL. */
@Injectable()
export class ProductImageService {
  private readonly logger = new Logger(ProductImageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  /** Uploads the new image first, so a failed upload leaves the current one in place. */
  async upload(
    context: CompanyContext,
    productId: string,
    file: Express.Multer.File,
    actor: AuthenticatedUser,
  ) {
    const extension = CONTENT_TYPE_EXTENSION[file.mimetype];
    if (!extension) {
      throw new BadRequestException(
        'Product image must be a PNG, JPEG or WebP image',
      );
    }
    const previousUrl = await this.requireImageUrl(context, productId);

    const key = `${KEY_PREFIX}${context.companyId}/${randomUUID()}.${extension}`;
    const imageUrl = await this.storageService.uploadFile(
      file.buffer,
      key,
      file.mimetype,
    );

    let product: Awaited<ReturnType<typeof this.save>>;
    try {
      product = await this.save(
        context,
        productId,
        actor,
        'PRODUCT_IMAGE_UPDATED',
        previousUrl,
        imageUrl,
      );
    } catch (error) {
      // Nothing points at the new file, so don't leave it behind.
      await this.discard(imageUrl);
      throw error;
    }

    await this.discard(previousUrl);
    return { success: true, data: product };
  }

  /** Removing the image of a product that has none is a no-op. */
  async remove(
    context: CompanyContext,
    productId: string,
    actor: AuthenticatedUser,
  ) {
    const previousUrl = await this.requireImageUrl(context, productId);
    const product = await this.save(
      context,
      productId,
      actor,
      'PRODUCT_IMAGE_REMOVED',
      previousUrl,
      null,
    );
    await this.discard(previousUrl);
    return { success: true, data: product };
  }

  private async requireImageUrl(
    context: CompanyContext,
    productId: string,
  ): Promise<string | null> {
    const product = await this.prisma.product.findFirst({
      where: {
        id: productId,
        tenantId: context.tenantId,
        companyId: context.companyId,
      },
      select: { imageUrl: true },
    });
    if (!product) throw new NotFoundException('Product was not found');
    return product.imageUrl;
  }

  private save(
    context: CompanyContext,
    productId: string,
    actor: AuthenticatedUser,
    action: string,
    previousUrl: string | null,
    imageUrl: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id: productId },
        data: { imageUrl },
        select: PRODUCT_SELECT,
      });
      await tx.auditLog.create({
        data: {
          tenantId: context.tenantId,
          companyId: context.companyId,
          actorUserId: actor.userId,
          actorType: 'COMPANY_MEMBER',
          action,
          entityType: 'Product',
          entityId: productId,
          beforeData: { imageUrl: previousUrl },
          afterData: { imageUrl },
        },
      });
      return updated;
    });
  }

  /** Best-effort cleanup: the product is already saved, so a storage error only leaves an unused file. */
  private async discard(url: string | null): Promise<void> {
    const index = url?.indexOf(KEY_PREFIX) ?? -1;
    if (!url || index === -1) return;
    try {
      await this.storageService.deleteFile(url.slice(index));
    } catch (error) {
      this.logger.warn({
        event: 'product_image_cleanup_failed',
        url,
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }
}
