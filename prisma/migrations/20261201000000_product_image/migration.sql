-- One main image per product (Cloudinary delivery URL). Nullable: existing products stay as they are.
ALTER TABLE `products` ADD COLUMN `imageUrl` VARCHAR(500) NULL;
