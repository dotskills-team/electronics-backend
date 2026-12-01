-- Shelf location of a product in a branch: RACK-SHELF-BIN (e.g. A-2-3).
CREATE TABLE `product_bin_locations` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `binCode` VARCHAR(8) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `product_bin_locations_tenantId_companyId_locationId_binCode_idx`(`tenantId`, `companyId`, `locationId`, `binCode`),
    INDEX `product_bin_locations_locationId_idx`(`locationId`),
    UNIQUE INDEX `product_bin_locations_productId_locationId_key`(`productId`, `locationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

ALTER TABLE `product_bin_locations` ADD CONSTRAINT `product_bin_locations_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `product_bin_locations` ADD CONSTRAINT `product_bin_locations_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
