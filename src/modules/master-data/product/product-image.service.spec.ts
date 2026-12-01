import { BadRequestException, NotFoundException } from '@nestjs/common';

import { ProductImageService } from './product-image.service';

describe('ProductImageService', () => {
  const tx = {
    product: { update: jest.fn() },
    auditLog: { create: jest.fn() },
  };
  const prisma = {
    product: { findFirst: jest.fn() },
    $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
  };
  const storage = { uploadFile: jest.fn(), deleteFile: jest.fn() };
  const service = new ProductImageService(prisma as any, storage as any);

  const context = { tenantId: 'tenant-1', companyId: 'company-1' } as any;
  const actor = { userId: 'user-1' } as any;
  const png = {
    buffer: Buffer.from('x'),
    mimetype: 'image/png',
  } as Express.Multer.File;

  const OLD_URL =
    'https://res.cloudinary.com/demo/image/upload/v1/product-images/company-1/old.png';
  const NEW_URL =
    'https://res.cloudinary.com/demo/image/upload/v2/product-images/company-1/new.png';

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.product.findFirst.mockResolvedValue({ imageUrl: OLD_URL });
    storage.uploadFile.mockResolvedValue(NEW_URL);
    storage.deleteFile.mockResolvedValue(undefined);
    tx.product.update.mockResolvedValue({ id: 'p1', imageUrl: NEW_URL });
  });

  it('rejects an unsupported type before touching storage or the database', async () => {
    const gif = { ...png, mimetype: 'image/gif' } as Express.Multer.File;
    await expect(service.upload(context, 'p1', gif, actor)).rejects.toThrow(
      BadRequestException,
    );
    expect(storage.uploadFile).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it("never uploads for a product outside the caller's company", async () => {
    prisma.product.findFirst.mockResolvedValue(null);
    await expect(service.upload(context, 'p1', png, actor)).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.product.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1', tenantId: 'tenant-1', companyId: 'company-1' },
      }),
    );
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('saves the new URL, writes an audit row and deletes the old file', async () => {
    await service.upload(context, 'p1', png, actor);

    expect(storage.uploadFile.mock.calls[0][1]).toMatch(
      /^product-images\/company-1\/[0-9a-f-]+\.png$/,
    );
    expect(tx.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { imageUrl: NEW_URL } }),
    );
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(storage.deleteFile).toHaveBeenCalledWith(
      'product-images/company-1/old.png',
    );
  });

  it('keeps the old image and discards the new file when saving fails', async () => {
    tx.product.update.mockRejectedValue(new Error('db down'));
    await expect(service.upload(context, 'p1', png, actor)).rejects.toThrow(
      'db down',
    );
    expect(storage.deleteFile).toHaveBeenCalledTimes(1);
    expect(storage.deleteFile).toHaveBeenCalledWith(
      'product-images/company-1/new.png',
    );
  });

  it('still succeeds when deleting the old file fails', async () => {
    storage.deleteFile.mockRejectedValue(new Error('cloud error'));
    await expect(
      service.upload(context, 'p1', png, actor),
    ).resolves.toMatchObject({ success: true });
  });

  it('removes the image and its file', async () => {
    await service.remove(context, 'p1', actor);
    expect(tx.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { imageUrl: null } }),
    );
    expect(storage.deleteFile).toHaveBeenCalledWith(
      'product-images/company-1/old.png',
    );
  });
});
