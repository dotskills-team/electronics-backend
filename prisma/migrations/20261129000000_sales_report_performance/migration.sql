-- Report performance: store each sale's cost on the sale row and index the
-- sales table for the report / history queries.

-- 1. Cost of goods sold per sale (SUM of line quantity * unitCost).
ALTER TABLE `sales` ADD COLUMN `cogsAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0;

-- 2. Backfill every existing sale from its lines (lines never change after
--    the sale is created, so this equals what the reports computed before).
UPDATE `sales` s
JOIN (
  SELECT `saleId`, SUM(`quantity` * `unitCost`) AS cogs
  FROM `sale_items`
  GROUP BY `saleId`
) x ON x.`saleId` = s.`id`
SET s.`cogsAmount` = x.cogs;

-- 3. Indexes. The covering index starts with the old (tenantId, companyId,
--    status, saleDate) index, so that one is replaced by it.
CREATE INDEX `sales_report_cover_idx` ON `sales`(`tenantId`, `companyId`, `status`, `saleDate`, `locationId`, `totalAmount`, `taxAmount`, `cogsAmount`);
CREATE INDEX `sales_location_date_idx` ON `sales`(`tenantId`, `companyId`, `locationId`, `status`, `saleDate`);
CREATE INDEX `sales_company_created_idx` ON `sales`(`tenantId`, `companyId`, `createdAt`);
CREATE INDEX `sales_location_created_idx` ON `sales`(`tenantId`, `companyId`, `locationId`, `createdAt`);
DROP INDEX `sales_tenantId_companyId_status_saleDate_idx` ON `sales`;
