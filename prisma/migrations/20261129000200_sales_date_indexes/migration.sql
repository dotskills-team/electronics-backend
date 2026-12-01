-- Sale history and recent transactions are ordered by saleDate, so the sale
-- indexes are keyed on saleDate (one for the company, one per branch). The
-- createdAt indexes and the status-in-the-middle branch index are replaced:
-- fewer indexes also means less work on every sale insert.
CREATE INDEX `sales_company_date_idx` ON `sales`(`tenantId`, `companyId`, `saleDate`);
CREATE INDEX `sales_location_saledate_idx` ON `sales`(`tenantId`, `companyId`, `locationId`, `saleDate`);
DROP INDEX `sales_company_created_idx` ON `sales`;
DROP INDEX `sales_location_created_idx` ON `sales`;
DROP INDEX `sales_location_date_idx` ON `sales`;
