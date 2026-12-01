-- Daily totals of COMPLETED sales per company / branch / UTC day, kept up to
-- date by the sale and void transactions. Reports read whole days from here.
-- Same collation as every other table, so joins with `sales` use indexes.

CREATE TABLE `sales_daily_summary` (
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `day` DATE NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `saleCount` INTEGER NOT NULL DEFAULT 0,
    `totalAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `taxAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `cogsAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,

    PRIMARY KEY (`tenantId`, `companyId`, `day`, `locationId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

CREATE TABLE `sales_daily_payment_summary` (
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `day` DATE NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `method` ENUM('CASH', 'CARD', 'BKASH', 'NAGAD', 'DUE') NOT NULL,
    `amount` DECIMAL(20, 4) NOT NULL DEFAULT 0,

    PRIMARY KEY (`tenantId`, `companyId`, `day`, `locationId`, `method`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- Backfill from every existing COMPLETED sale.
INSERT INTO `sales_daily_summary` (`tenantId`, `companyId`, `day`, `locationId`, `saleCount`, `totalAmount`, `taxAmount`, `cogsAmount`)
SELECT `tenantId`, `companyId`, DATE(`saleDate`), `locationId`, COUNT(*), SUM(`totalAmount`), SUM(`taxAmount`), SUM(`cogsAmount`)
FROM `sales`
WHERE `status` = 'COMPLETED'
GROUP BY `tenantId`, `companyId`, DATE(`saleDate`), `locationId`;

INSERT INTO `sales_daily_payment_summary` (`tenantId`, `companyId`, `day`, `locationId`, `method`, `amount`)
SELECT s.`tenantId`, s.`companyId`, DATE(s.`saleDate`), s.`locationId`, p.`method`, SUM(p.`amount`)
FROM `sales` s
JOIN `sale_payments` p ON p.`saleId` = s.`id`
WHERE s.`status` = 'COMPLETED'
GROUP BY s.`tenantId`, s.`companyId`, DATE(s.`saleDate`), s.`locationId`, p.`method`;
