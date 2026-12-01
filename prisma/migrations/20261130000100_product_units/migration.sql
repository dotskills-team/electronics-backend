-- Product-specific units (own conversion rate + retail/wholesale price),
-- a base-unit wholesale price, and the conversion rate frozen on every
-- sale / purchase-order line.

ALTER TABLE `products` ADD COLUMN `wholesalePrice` DECIMAL(20, 4) NULL;
ALTER TABLE `purchase_order_items` ADD COLUMN `conversionFactor` DECIMAL(14, 4) NULL;
ALTER TABLE `sale_items` ADD COLUMN `conversionFactor` DECIMAL(14, 4) NULL;

CREATE TABLE `product_units` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `unitId` CHAR(36) NOT NULL,
    `conversionFactor` DECIMAL(14, 4) NOT NULL,
    `salePrice` DECIMAL(20, 4) NULL,
    `wholesalePrice` DECIMAL(20, 4) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,
    INDEX `product_units_unitId_idx`(`unitId`),
    UNIQUE INDEX `product_units_productId_unitId_key`(`productId`, `unitId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

ALTER TABLE `product_units` ADD CONSTRAINT `product_units_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `product_units` ADD CONSTRAINT `product_units_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Freeze the rate every existing line was written with (until now it was
-- re-read from the company unit at receive/void/return time): no unit = 1.
UPDATE `sale_items` si LEFT JOIN `units` u ON u.`id` = si.`unitId`
SET si.`conversionFactor` = IF(si.`unitId` IS NULL, 1, COALESCE(u.`conversionFactor`, 1));
UPDATE `purchase_order_items` pi LEFT JOIN `units` u ON u.`id` = pi.`unitId`
SET pi.`conversionFactor` = IF(pi.`unitId` IS NULL, 1, COALESCE(u.`conversionFactor`, 1));
