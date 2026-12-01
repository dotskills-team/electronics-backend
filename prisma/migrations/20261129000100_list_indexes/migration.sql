-- Indexes for the paginated customer list and the company-wide payment histories.
CREATE INDEX `customers_company_name_idx` ON `customers`(`tenantId`, `companyId`, `name`);
CREATE INDEX `customer_due_ledger_company_created_idx` ON `customer_due_ledger`(`tenantId`, `companyId`, `createdAt`);
CREATE INDEX `supplier_payable_ledger_company_created_idx` ON `supplier_payable_ledger`(`tenantId`, `companyId`, `createdAt`);
