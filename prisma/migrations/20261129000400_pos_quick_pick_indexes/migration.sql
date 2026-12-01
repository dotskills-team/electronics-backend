-- Covering indexes for "which products sold at this branch lately" (POS quick
-- picks / top selling): sales by branch + date with status, then the products
-- of those sales. Each replaces a narrower index with the same leading columns.
CREATE INDEX `sales_location_saledate_status_idx` ON `sales`(`tenantId`, `companyId`, `locationId`, `saleDate`, `status`);
DROP INDEX `sales_location_saledate_idx` ON `sales`;
CREATE INDEX `sale_items_sale_product_idx` ON `sale_items`(`saleId`, `productId`);
DROP INDEX `sale_items_saleId_idx` ON `sale_items`;
