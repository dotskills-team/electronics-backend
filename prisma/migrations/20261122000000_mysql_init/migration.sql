-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `email` VARCHAR(200) NULL,
    `phone` VARCHAR(32) NULL,
    `passwordHash` TEXT NULL,
    `fullName` VARCHAR(160) NOT NULL,
    `profileImageUrl` VARCHAR(500) NULL,
    `preferredLocale` VARCHAR(20) NOT NULL DEFAULT 'bn-BD',
    `timezone` VARCHAR(80) NOT NULL DEFAULT 'Asia/Dhaka',
    `status` ENUM('ACTIVE', 'INACTIVE', 'LOCKED', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
    `emailVerifiedAt` DATETIME(6) NULL,
    `phoneVerifiedAt` DATETIME(6) NULL,
    `passwordChangedAt` DATETIME(6) NULL,
    `failedLoginCount` INTEGER NOT NULL DEFAULT 0,
    `lockedUntil` DATETIME(6) NULL,
    `lastLoginAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,
    `deletedAt` DATETIME(6) NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_phone_key`(`phone`),
    INDEX `users_status_deletedAt_idx`(`status`, `deletedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `auth_sessions` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `refreshTokenHash` CHAR(64) NOT NULL,
    `deviceId` VARCHAR(160) NULL,
    `ipAddress` VARCHAR(45) NULL,
    `userAgent` TEXT NULL,
    `issuedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `lastSeenAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `expiresAt` DATETIME(6) NOT NULL,
    `revokedAt` DATETIME(6) NULL,
    `revokeReason` VARCHAR(120) NULL,
    `replacedByHash` CHAR(64) NULL,

    UNIQUE INDEX `auth_sessions_refreshTokenHash_key`(`refreshTokenHash`),
    INDEX `auth_sessions_userId_revokedAt_expiresAt_idx`(`userId`, `revokedAt`, `expiresAt`),
    INDEX `auth_sessions_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `password_reset_tokens` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `requestIp` VARCHAR(45) NULL,
    `expiresAt` DATETIME(6) NOT NULL,
    `usedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `password_reset_tokens_tokenHash_key`(`tokenHash`),
    INDEX `password_reset_tokens_userId_usedAt_idx`(`userId`, `usedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `login_events` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NULL,
    `email` VARCHAR(200) NULL,
    `success` BOOLEAN NOT NULL,
    `reason` VARCHAR(120) NULL,
    `ipAddress` VARCHAR(45) NULL,
    `userAgent` TEXT NULL,
    `occurredAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `login_events_userId_occurredAt_idx`(`userId`, `occurredAt`),
    INDEX `login_events_email_occurredAt_idx`(`email`, `occurredAt`),
    INDEX `login_events_success_occurredAt_idx`(`success`, `occurredAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `platform_members` (
    `id` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `employeeCode` VARCHAR(50) NULL,
    `status` ENUM('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED') NOT NULL DEFAULT 'INVITED',
    `invitedAt` DATETIME(6) NULL,
    `activatedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `platform_members_userId_key`(`userId`),
    UNIQUE INDEX `platform_members_employeeCode_key`(`employeeCode`),
    INDEX `platform_members_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `platform_roles` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,
    `isSystem` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `platform_roles_code_key`(`code`),
    INDEX `platform_roles_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `platform_member_roles` (
    `platformMemberId` CHAR(36) NOT NULL,
    `platformRoleId` CHAR(36) NOT NULL,
    `assignedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `assignedByUserId` CHAR(36) NULL,

    INDEX `platform_member_roles_platformRoleId_idx`(`platformRoleId`),
    PRIMARY KEY (`platformMemberId`, `platformRoleId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `features` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(80) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `module` VARCHAR(80) NOT NULL,
    `description` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `configSchema` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `features_code_key`(`code`),
    INDEX `features_module_status_idx`(`module`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `plans` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` TEXT NULL,
    `trialDays` INTEGER NOT NULL DEFAULT 0,
    `isPublic` BOOLEAN NOT NULL DEFAULT true,
    `isDefaultTrial` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `plans_code_key`(`code`),
    INDEX `plans_status_isPublic_idx`(`status`, `isPublic`),
    INDEX `plans_isDefaultTrial_idx`(`isDefaultTrial`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `plan_prices` (
    `id` CHAR(36) NOT NULL,
    `planId` CHAR(36) NOT NULL,
    `billingCycle` ENUM('MONTHLY', 'YEARLY') NOT NULL,
    `currencyCode` CHAR(3) NOT NULL DEFAULT 'BDT',
    `amount` DECIMAL(20, 4) NOT NULL,
    `effectiveFrom` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `effectiveTo` DATETIME(6) NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `plan_prices_planId_billingCycle_isActive_effectiveFrom_idx`(`planId`, `billingCycle`, `isActive`, `effectiveFrom`),
    UNIQUE INDEX `plan_prices_planId_billingCycle_currencyCode_effectiveFrom_key`(`planId`, `billingCycle`, `currencyCode`, `effectiveFrom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `plan_features` (
    `planId` CHAR(36) NOT NULL,
    `featureId` CHAR(36) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `limits` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `plan_features_featureId_idx`(`featureId`),
    PRIMARY KEY (`planId`, `featureId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `tenants` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `slug` VARCHAR(120) NOT NULL,
    `status` ENUM('DRAFT', 'TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `trialEndsAt` DATETIME(6) NULL,
    `activatedAt` DATETIME(6) NULL,
    `suspendedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `tenants_code_key`(`code`),
    UNIQUE INDEX `tenants_slug_key`(`slug`),
    INDEX `tenants_status_trialEndsAt_idx`(`status`, `trialEndsAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `industries` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(50) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` TEXT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `industries_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `companies` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `industryId` CHAR(36) NOT NULL,
    `createdByUserId` CHAR(36) NULL,
    `code` VARCHAR(40) NOT NULL,
    `legalName` VARCHAR(200) NOT NULL,
    `tradeName` VARCHAR(200) NULL,
    `logoUrl` VARCHAR(500) NULL,
    `email` VARCHAR(200) NULL,
    `phone` VARCHAR(32) NULL,
    `taxId` VARCHAR(80) NULL,
    `registrationNo` VARCHAR(80) NULL,
    `baseCurrencyCode` CHAR(3) NOT NULL DEFAULT 'BDT',
    `timezone` VARCHAR(80) NOT NULL DEFAULT 'Asia/Dhaka',
    `status` ENUM('DRAFT', 'ONBOARDING', 'READY', 'LIVE', 'SUSPENDED', 'CLOSED') NOT NULL DEFAULT 'DRAFT',
    `goLiveAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `companies_tenantId_status_idx`(`tenantId`, `status`),
    INDEX `companies_industryId_status_idx`(`industryId`, `status`),
    UNIQUE INDEX `companies_tenantId_code_key`(`tenantId`, `code`),
    UNIQUE INDEX `companies_tenantId_id_key`(`tenantId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `locations` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `locationType` ENUM('BRANCH', 'WAREHOUSE') NOT NULL,
    `address` TEXT NULL,
    `isSalesEnabled` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `locations_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `locations_tenantId_companyId_name_key`(`tenantId`, `companyId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `categories` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `parentCategoryId` CHAR(36) NULL,
    `name` VARCHAR(120) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `categories_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `categories_tenantId_companyId_name_key`(`tenantId`, `companyId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `units` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `baseUnitId` CHAR(36) NULL,
    `name` VARCHAR(60) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `conversionFactor` DECIMAL(14, 4) NOT NULL DEFAULT 1,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `units_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `units_tenantId_companyId_code_key`(`tenantId`, `companyId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `categoryId` CHAR(36) NULL,
    `baseUnitId` CHAR(36) NOT NULL,
    `sku` VARCHAR(60) NOT NULL,
    `barcode` VARCHAR(64) NULL,
    `name` VARCHAR(200) NOT NULL,
    `costPrice` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `salePrice` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `reorderLevel` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `sellByWeight` BOOLEAN NOT NULL DEFAULT false,
    `hasVariants` BOOLEAN NOT NULL DEFAULT false,
    `warrantyType` ENUM('WARRANTY', 'GUARANTEE') NULL,
    `warrantyMonths` INTEGER NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `products_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    INDEX `products_categoryId_idx`(`categoryId`),
    UNIQUE INDEX `products_tenantId_companyId_sku_key`(`tenantId`, `companyId`, `sku`),
    UNIQUE INDEX `products_tenantId_companyId_barcode_key`(`tenantId`, `companyId`, `barcode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `variant_attributes` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `variant_attributes_tenantId_companyId_name_key`(`tenantId`, `companyId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `variant_attribute_values` (
    `id` CHAR(36) NOT NULL,
    `attributeId` CHAR(36) NOT NULL,
    `value` VARCHAR(80) NOT NULL,

    UNIQUE INDEX `variant_attribute_values_attributeId_value_key`(`attributeId`, `value`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `product_variants` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `sku` VARCHAR(60) NOT NULL,
    `barcode` VARCHAR(64) NULL,
    `costPrice` DECIMAL(20, 4) NOT NULL,
    `salePrice` DECIMAL(20, 4) NOT NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `product_variants_tenantId_companyId_productId_status_idx`(`tenantId`, `companyId`, `productId`, `status`),
    UNIQUE INDEX `product_variants_tenantId_companyId_sku_key`(`tenantId`, `companyId`, `sku`),
    UNIQUE INDEX `product_variants_tenantId_companyId_barcode_key`(`tenantId`, `companyId`, `barcode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `product_variant_attribute_values` (
    `variantId` CHAR(36) NOT NULL,
    `attributeValueId` CHAR(36) NOT NULL,

    PRIMARY KEY (`variantId`, `attributeValueId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `phone` VARCHAR(32) NULL,
    `email` VARCHAR(200) NULL,
    `address` TEXT NULL,
    `customerType` ENUM('RETAIL', 'WHOLESALE') NOT NULL DEFAULT 'RETAIL',
    `dueBalance` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `customers_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `customers_tenantId_companyId_phone_key`(`tenantId`, `companyId`, `phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `suppliers` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `phone` VARCHAR(32) NULL,
    `email` VARCHAR(200) NULL,
    `address` TEXT NULL,
    `payableBalance` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `suppliers_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `suppliers_tenantId_companyId_phone_key`(`tenantId`, `companyId`, `phone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `inventory` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `locationId` CHAR(36) NOT NULL,
    `quantity` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `inventory_tenantId_companyId_locationId_productId_variantId_idx`(`tenantId`, `companyId`, `locationId`, `productId`, `variantId`),
    INDEX `inventory_tenantId_companyId_productId_idx`(`tenantId`, `companyId`, `productId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `stock_movements` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `locationId` CHAR(36) NOT NULL,
    `movementType` ENUM('PURCHASE', 'SALE', 'TRANSFER_IN', 'TRANSFER_OUT', 'ADJUSTMENT', 'SALE_RETURN_IN', 'PURCHASE_RETURN_OUT', 'SALE_VOID_IN') NOT NULL,
    `changeQty` DECIMAL(14, 4) NOT NULL,
    `balanceAfter` DECIMAL(14, 4) NOT NULL,
    `unitCost` DECIMAL(20, 4) NULL,
    `reason` ENUM('DAMAGE', 'THEFT_SHRINKAGE', 'COUNT_MISMATCH', 'EXPIRED', 'OPENING_STOCK', 'OTHER') NULL,
    `referenceId` CHAR(36) NULL,
    `actorUserId` CHAR(36) NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `stock_movements_tenantId_companyId_productId_locationId_crea_idx`(`tenantId`, `companyId`, `productId`, `locationId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `stock_adjustments` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `stock_adjustments_tenantId_companyId_createdAt_idx`(`tenantId`, `companyId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `purchase_order_sequences` (
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `yearKey` VARCHAR(4) NOT NULL,
    `lastNumber` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`tenantId`, `companyId`, `yearKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `purchase_orders` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `supplierId` CHAR(36) NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `orderNumber` VARCHAR(40) NOT NULL,
    `status` ENUM('DRAFT', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `orderDate` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `totalAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `note` TEXT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `purchase_orders_tenantId_companyId_status_orderDate_idx`(`tenantId`, `companyId`, `status`, `orderDate`),
    UNIQUE INDEX `purchase_orders_tenantId_companyId_orderNumber_key`(`tenantId`, `companyId`, `orderNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `purchase_order_items` (
    `id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `purchaseOrderId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `unitId` CHAR(36) NULL,
    `orderedQty` DECIMAL(14, 4) NOT NULL,
    `receivedQty` DECIMAL(14, 4) NOT NULL DEFAULT 0,
    `unitCost` DECIMAL(20, 4) NOT NULL,

    INDEX `purchase_order_items_purchaseOrderId_idx`(`purchaseOrderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `goods_receipts` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `purchaseOrderId` CHAR(36) NOT NULL,
    `receivedDate` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `billImageUrl` TEXT NULL,
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `goods_receipts_tenantId_companyId_purchaseOrderId_idx`(`tenantId`, `companyId`, `purchaseOrderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `purchase_returns` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `purchaseOrderId` CHAR(36) NOT NULL,
    `reason` TEXT NOT NULL,
    `refundAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `returnDate` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `purchase_returns_tenantId_companyId_purchaseOrderId_idx`(`tenantId`, `companyId`, `purchaseOrderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `stock_transfers` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `fromLocationId` CHAR(36) NOT NULL,
    `toLocationId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `quantity` DECIMAL(14, 4) NOT NULL,
    `status` ENUM('PENDING', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `dispatchedAt` DATETIME(6) NULL,
    `receivedAt` DATETIME(6) NULL,
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `stock_transfers_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `supplier_payable_ledger` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `supplierId` CHAR(36) NOT NULL,
    `entryType` ENUM('PAYABLE', 'PAYMENT') NOT NULL,
    `amount` DECIMAL(20, 4) NOT NULL,
    `referenceId` CHAR(36) NULL,
    `note` TEXT NULL,
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `supplier_payable_ledger_tenantId_companyId_supplierId_create_idx`(`tenantId`, `companyId`, `supplierId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `sale_sequences` (
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `yearKey` VARCHAR(4) NOT NULL,
    `lastNumber` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`tenantId`, `companyId`, `yearKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `sales` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `customerId` CHAR(36) NULL,
    `processedByUserId` CHAR(36) NOT NULL,
    `cashDrawerSessionId` CHAR(36) NULL,
    `saleNumber` VARCHAR(40) NOT NULL,
    `status` ENUM('COMPLETED', 'VOIDED', 'NEEDS_REVIEW') NOT NULL DEFAULT 'COMPLETED',
    `idempotencyKey` VARCHAR(200) NULL,
    `saleDate` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `subtotal` DECIMAL(20, 4) NOT NULL,
    `itemDiscountTotal` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `saleDiscountAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `taxAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `totalAmount` DECIMAL(20, 4) NOT NULL,
    `voidedAt` DATETIME(6) NULL,
    `voidReason` TEXT NULL,
    `voidedByUserId` CHAR(36) NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `sales_tenantId_companyId_status_saleDate_idx`(`tenantId`, `companyId`, `status`, `saleDate`),
    INDEX `sales_cashDrawerSessionId_idx`(`cashDrawerSessionId`),
    UNIQUE INDEX `sales_tenantId_companyId_saleNumber_key`(`tenantId`, `companyId`, `saleNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `sale_items` (
    `id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `saleId` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `variantId` CHAR(36) NULL,
    `unitId` CHAR(36) NULL,
    `productName` VARCHAR(200) NOT NULL,
    `quantity` DECIMAL(14, 4) NOT NULL,
    `unitPrice` DECIMAL(20, 4) NOT NULL,
    `unitCost` DECIMAL(20, 4) NOT NULL,
    `discountAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `subtotal` DECIMAL(20, 4) NOT NULL,
    `serialNote` VARCHAR(500) NULL,
    `warrantyType` ENUM('WARRANTY', 'GUARANTEE') NULL,
    `warrantyMonths` INTEGER NULL,
    `warrantyExpiresAt` DATETIME(6) NULL,

    INDEX `sale_items_saleId_idx`(`saleId`),
    INDEX `sale_items_productId_saleId_idx`(`productId`, `saleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `sale_payments` (
    `id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `saleId` CHAR(36) NOT NULL,
    `method` ENUM('CASH', 'CARD', 'BKASH', 'NAGAD', 'DUE') NOT NULL,
    `amount` DECIMAL(20, 4) NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `sale_payments_saleId_idx`(`saleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `sale_returns` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `saleId` CHAR(36) NOT NULL,
    `reason` TEXT NOT NULL,
    `refundAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `returnDate` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `sale_returns_tenantId_companyId_saleId_idx`(`tenantId`, `companyId`, `saleId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `customer_due_ledger` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `customerId` CHAR(36) NOT NULL,
    `entryType` ENUM('DUE', 'PAYMENT') NOT NULL,
    `amount` DECIMAL(20, 4) NOT NULL,
    `referenceId` CHAR(36) NULL,
    `note` TEXT NULL,
    `actorUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `customer_due_ledger_tenantId_companyId_customerId_createdAt_idx`(`tenantId`, `companyId`, `customerId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `cash_drawer_sessions` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `cashierId` CHAR(36) NOT NULL,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `shiftStart` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `shiftEnd` DATETIME(6) NULL,
    `openingBalance` DECIMAL(20, 4) NOT NULL,
    `expectedClosingBalance` DECIMAL(20, 4) NULL,
    `actualClosingBalance` DECIMAL(20, 4) NULL,
    `variance` DECIMAL(20, 4) NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `cash_drawer_sessions_tenantId_companyId_cashierId_idx`(`tenantId`, `companyId`, `cashierId`),
    INDEX `cash_drawer_sessions_tenantId_companyId_locationId_status_idx`(`tenantId`, `companyId`, `locationId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_settings` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `enableMultiUnit` BOOLEAN NOT NULL DEFAULT true,
    `enableCustomerDue` BOOLEAN NOT NULL DEFAULT true,
    `enableBarcode` BOOLEAN NOT NULL DEFAULT true,
    `enableMultiLocation` BOOLEAN NOT NULL DEFAULT false,
    `allowNegativeStock` BOOLEAN NOT NULL DEFAULT false,
    `maxCustomerDueLimit` DECIMAL(20, 4) NULL,
    `maxSupplierPayableLimit` DECIMAL(20, 4) NULL,
    `enableTax` BOOLEAN NOT NULL DEFAULT false,
    `defaultTaxRate` DECIMAL(6, 3) NOT NULL DEFAULT 0,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `company_settings_companyId_key`(`companyId`),
    INDEX `company_settings_tenantId_companyId_idx`(`tenantId`, `companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_members` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `userId` CHAR(36) NOT NULL,
    `employeeCode` VARCHAR(50) NULL,
    `designation` VARCHAR(120) NULL,
    `status` ENUM('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED') NOT NULL DEFAULT 'INVITED',
    `invitedAt` DATETIME(6) NULL,
    `joinedAt` DATETIME(6) NULL,
    `activatedAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `company_members_userId_status_idx`(`userId`, `status`),
    INDEX `company_members_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `company_members_tenantId_companyId_userId_key`(`tenantId`, `companyId`, `userId`),
    UNIQUE INDEX `company_members_tenantId_companyId_employeeCode_key`(`tenantId`, `companyId`, `employeeCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_roles` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` TEXT NULL,
    `isSystem` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    INDEX `company_roles_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    UNIQUE INDEX `company_roles_tenantId_companyId_code_key`(`tenantId`, `companyId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_member_roles` (
    `companyMemberId` CHAR(36) NOT NULL,
    `companyRoleId` CHAR(36) NOT NULL,
    `assignedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `assignedByUserId` CHAR(36) NULL,
    `expiresAt` DATETIME(6) NULL,

    INDEX `company_member_roles_companyRoleId_idx`(`companyRoleId`),
    PRIMARY KEY (`companyMemberId`, `companyRoleId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_member_scopes` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `companyMemberId` CHAR(36) NOT NULL,
    `scopeType` ENUM('COMPANY', 'BRANCH', 'WAREHOUSE', 'POS_COUNTER') NOT NULL,
    `scopeKey` VARCHAR(120) NOT NULL DEFAULT '*',
    `conditions` JSON NULL,
    `validFrom` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `validUntil` DATETIME(6) NULL,
    `assignedByUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `company_member_scopes_tenantId_companyId_scopeType_scopeKey__idx`(`tenantId`, `companyId`, `scopeType`, `scopeKey`, `validUntil`),
    UNIQUE INDEX `company_member_scopes_companyMemberId_scopeType_scopeKey_key`(`companyMemberId`, `scopeType`, `scopeKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_member_locations` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `companyMemberId` CHAR(36) NOT NULL,
    `locationId` CHAR(36) NOT NULL,
    `assignedByUserId` CHAR(36) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `company_member_locations_tenantId_companyId_companyMemberId_idx`(`tenantId`, `companyId`, `companyMemberId`),
    UNIQUE INDEX `company_member_locations_companyMemberId_locationId_key`(`companyMemberId`, `locationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `type` ENUM('OUT_OF_STOCK', 'LOW_STOCK', 'CASH_DRAWER_VARIANCE', 'CUSTOMER_DUE_OVERDUE', 'SUPPLIER_PAYABLE_OVERDUE', 'SUBSCRIPTION_EXPIRING_SOON', 'SUBSCRIPTION_PAST_DUE', 'STAFF_ACTIVITY', 'SALE_NEEDS_REVIEW') NOT NULL,
    `relatedEntityType` ENUM('PRODUCT', 'CASH_DRAWER_SESSION', 'CUSTOMER', 'SUPPLIER', 'SUBSCRIPTION', 'COMPANY_MEMBER', 'SALE') NOT NULL,
    `relatedEntityId` CHAR(36) NOT NULL,
    `locationId` CHAR(36) NULL,
    `metadata` JSON NOT NULL,
    `isRead` BOOLEAN NOT NULL DEFAULT false,
    `readAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `notifications_tenantId_companyId_isRead_createdAt_idx`(`tenantId`, `companyId`, `isRead`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_ownerships` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NOT NULL,
    `companyMemberId` CHAR(36) NOT NULL,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,
    `startedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `endedAt` DATETIME(6) NULL,
    `assignedByUserId` CHAR(36) NULL,

    INDEX `company_ownerships_tenantId_companyId_endedAt_idx`(`tenantId`, `companyId`, `endedAt`),
    INDEX `company_ownerships_companyMemberId_endedAt_idx`(`companyMemberId`, `endedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `subscriptions` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NULL,
    `planId` CHAR(36) NOT NULL,
    `status` ENUM('TRIALING', 'ACTIVE', 'PAST_DUE', 'GRACE', 'SUSPENDED', 'CANCELLED', 'EXPIRED') NOT NULL DEFAULT 'TRIALING',
    `billingCycle` ENUM('MONTHLY', 'YEARLY') NOT NULL,
    `startsAt` DATETIME(6) NOT NULL,
    `trialEndsAt` DATETIME(6) NULL,
    `currentPeriodStart` DATETIME(6) NOT NULL,
    `currentPeriodEnd` DATETIME(6) NOT NULL,
    `graceEndsAt` DATETIME(6) NULL,
    `cancelledAt` DATETIME(6) NULL,
    `autoRenew` BOOLEAN NOT NULL DEFAULT true,
    `priceSnapshot` JSON NOT NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,
    `suspendedAt` DATETIME(6) NULL,
    `pastDueEndsAt` DATETIME(6) NULL,
    `suspensionExpiresAt` DATETIME(6) NULL,
    `isComplimentary` BOOLEAN NOT NULL DEFAULT false,

    INDEX `subscriptions_tenantId_status_currentPeriodEnd_idx`(`tenantId`, `status`, `currentPeriodEnd`),
    INDEX `subscriptions_companyId_status_currentPeriodEnd_idx`(`companyId`, `status`, `currentPeriodEnd`),
    INDEX `subscriptions_status_trialEndsAt_idx`(`status`, `trialEndsAt`),
    INDEX `subscriptions_status_pastDueEndsAt_idx`(`status`, `pastDueEndsAt`),
    INDEX `subscriptions_status_graceEndsAt_idx`(`status`, `graceEndsAt`),
    INDEX `subscriptions_status_suspensionExpiresAt_idx`(`status`, `suspensionExpiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `billings` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NULL,
    `subscriptionId` CHAR(36) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `billingCycle` ENUM('MONTHLY', 'YEARLY') NOT NULL,
    `currencyCode` CHAR(3) NOT NULL,
    `amount` DECIMAL(20, 4) NOT NULL,
    `periodStart` DATETIME(6) NOT NULL,
    `periodEnd` DATETIME(6) NOT NULL,
    `dueAt` DATETIME(6) NOT NULL,
    `processedAt` DATETIME(6) NULL,
    `failedAt` DATETIME(6) NULL,
    `cancelledAt` DATETIME(6) NULL,
    `attemptCount` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(6) NULL,
    `idempotencyKey` VARCHAR(200) NOT NULL,
    `priceSnapshot` JSON NOT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `billings_idempotencyKey_key`(`idempotencyKey`),
    INDEX `billings_tenantId_status_dueAt_idx`(`tenantId`, `status`, `dueAt`),
    INDEX `billings_companyId_status_dueAt_idx`(`companyId`, `status`, `dueAt`),
    INDEX `billings_subscriptionId_periodStart_periodEnd_idx`(`subscriptionId`, `periodStart`, `periodEnd`),
    INDEX `billings_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    UNIQUE INDEX `billings_subscriptionId_periodStart_periodEnd_key`(`subscriptionId`, `periodStart`, `periodEnd`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `billing_attempts` (
    `id` CHAR(36) NOT NULL,
    `billingId` CHAR(36) NOT NULL,
    `attemptNumber` INTEGER NOT NULL,
    `status` ENUM('STARTED', 'SUCCEEDED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'STARTED',
    `attemptedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `completedAt` DATETIME(6) NULL,
    `failureCode` VARCHAR(100) NULL,
    `failureMessage` TEXT NULL,
    `idempotencyKey` VARCHAR(200) NOT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `billing_attempts_idempotencyKey_key`(`idempotencyKey`),
    INDEX `billing_attempts_billingId_createdAt_idx`(`billingId`, `createdAt`),
    INDEX `billing_attempts_status_attemptedAt_idx`(`status`, `attemptedAt`),
    UNIQUE INDEX `billing_attempts_billingId_attemptNumber_key`(`billingId`, `attemptNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `invoices` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NULL,
    `subscriptionId` CHAR(36) NOT NULL,
    `billingId` CHAR(36) NOT NULL,
    `invoiceNumber` VARCHAR(40) NOT NULL,
    `status` ENUM('DRAFT', 'ISSUED', 'PAID', 'VOID') NOT NULL DEFAULT 'DRAFT',
    `currencyCode` CHAR(3) NOT NULL,
    `subtotal` DECIMAL(20, 4) NOT NULL,
    `discountAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `taxAmount` DECIMAL(20, 4) NOT NULL DEFAULT 0,
    `totalAmount` DECIMAL(20, 4) NOT NULL,
    `priceSnapshot` JSON NOT NULL,
    `issuedAt` DATETIME(6) NULL,
    `dueAt` DATETIME(6) NOT NULL,
    `paidAt` DATETIME(6) NULL,
    `cancelledAt` DATETIME(6) NULL,
    `voidedAt` DATETIME(6) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `invoices_billingId_key`(`billingId`),
    UNIQUE INDEX `invoices_invoiceNumber_key`(`invoiceNumber`),
    INDEX `invoices_tenantId_status_dueAt_idx`(`tenantId`, `status`, `dueAt`),
    INDEX `invoices_companyId_status_idx`(`companyId`, `status`),
    INDEX `invoices_subscriptionId_createdAt_idx`(`subscriptionId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `invoice_sequences` (
    `yearKey` VARCHAR(4) NOT NULL,
    `lastNumber` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`yearKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NULL,
    `subscriptionId` CHAR(36) NOT NULL,
    `invoiceId` CHAR(36) NOT NULL,
    `provider` ENUM('SSLCOMMERZ', 'MANUAL') NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `currencyCode` CHAR(3) NOT NULL,
    `amount` DECIMAL(20, 4) NOT NULL,
    `providerTransactionId` VARCHAR(64) NOT NULL,
    `gatewayReference` VARCHAR(64) NULL,
    `idempotencyKey` VARCHAR(200) NOT NULL,
    `failureReason` TEXT NULL,
    `rawInitiateResponse` JSON NULL,
    `rawVerifyResponse` JSON NULL,
    `metadata` JSON NULL,
    `initiatedAt` DATETIME(6) NULL,
    `succeededAt` DATETIME(6) NULL,
    `failedAt` DATETIME(6) NULL,
    `cancelledAt` DATETIME(6) NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `payments_providerTransactionId_key`(`providerTransactionId`),
    UNIQUE INDEX `payments_gatewayReference_key`(`gatewayReference`),
    UNIQUE INDEX `payments_idempotencyKey_key`(`idempotencyKey`),
    INDEX `payments_tenantId_status_idx`(`tenantId`, `status`),
    INDEX `payments_companyId_status_idx`(`companyId`, `status`),
    INDEX `payments_invoiceId_status_idx`(`invoiceId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `subscription_events` (
    `id` CHAR(36) NOT NULL,
    `subscriptionId` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NOT NULL,
    `companyId` CHAR(36) NULL,
    `fromStatus` ENUM('TRIALING', 'ACTIVE', 'PAST_DUE', 'GRACE', 'SUSPENDED', 'CANCELLED', 'EXPIRED') NULL,
    `toStatus` ENUM('TRIALING', 'ACTIVE', 'PAST_DUE', 'GRACE', 'SUSPENDED', 'CANCELLED', 'EXPIRED') NOT NULL,
    `reason` VARCHAR(160) NOT NULL,
    `source` VARCHAR(40) NOT NULL,
    `actorUserId` CHAR(36) NULL,
    `idempotencyKey` VARCHAR(200) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `subscription_events_idempotencyKey_key`(`idempotencyKey`),
    INDEX `subscription_events_subscriptionId_createdAt_idx`(`subscriptionId`, `createdAt`),
    INDEX `subscription_events_tenantId_companyId_createdAt_idx`(`tenantId`, `companyId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `invitations` (
    `id` CHAR(36) NOT NULL,
    `type` ENUM('COMPANY_OWNER', 'COMPANY_STAFF', 'PLATFORM_MEMBER') NOT NULL,
    `status` ENUM('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED') NOT NULL DEFAULT 'PENDING',
    `tenantId` CHAR(36) NULL,
    `companyId` CHAR(36) NULL,
    `invitedUserId` CHAR(36) NULL,
    `email` VARCHAR(200) NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `expiresAt` DATETIME(6) NOT NULL,
    `acceptedAt` DATETIME(6) NULL,
    `revokedAt` DATETIME(6) NULL,
    `sentByUserId` CHAR(36) NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `invitations_tokenHash_key`(`tokenHash`),
    INDEX `invitations_email_status_expiresAt_idx`(`email`, `status`, `expiresAt`),
    INDEX `invitations_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` CHAR(36) NOT NULL,
    `tenantId` CHAR(36) NULL,
    `companyId` CHAR(36) NULL,
    `actorUserId` CHAR(36) NULL,
    `actorType` ENUM('PLATFORM_MEMBER', 'COMPANY_MEMBER', 'SYSTEM') NOT NULL DEFAULT 'SYSTEM',
    `action` VARCHAR(120) NOT NULL,
    `entityType` VARCHAR(100) NOT NULL,
    `entityId` CHAR(36) NULL,
    `requestId` CHAR(36) NULL,
    `ipAddress` VARCHAR(45) NULL,
    `userAgent` TEXT NULL,
    `beforeData` JSON NULL,
    `afterData` JSON NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `audit_logs_tenantId_companyId_entityType_entityId_createdAt_idx`(`tenantId`, `companyId`, `entityType`, `entityId`, `createdAt`),
    INDEX `audit_logs_actorUserId_createdAt_idx`(`actorUserId`, `createdAt`),
    INDEX `audit_logs_action_createdAt_idx`(`action`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `permissions` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(120) NOT NULL,
    `moduleCode` VARCHAR(80) NOT NULL,
    `resource` VARCHAR(80) NOT NULL,
    `action` VARCHAR(80) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `description` TEXT NULL,
    `isSystem` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updatedAt` DATETIME(6) NOT NULL,

    UNIQUE INDEX `permissions_code_key`(`code`),
    INDEX `permissions_moduleCode_status_idx`(`moduleCode`, `status`),
    INDEX `permissions_resource_action_status_idx`(`resource`, `action`, `status`),
    UNIQUE INDEX `permissions_moduleCode_resource_action_key`(`moduleCode`, `resource`, `action`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `platform_role_permissions` (
    `platformRoleId` CHAR(36) NOT NULL,
    `permissionId` CHAR(36) NOT NULL,
    `effect` ENUM('ALLOW', 'DENY') NOT NULL DEFAULT 'ALLOW',
    `conditions` JSON NULL,
    `assignedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `assignedByUserId` CHAR(36) NULL,

    INDEX `platform_role_permissions_permissionId_effect_idx`(`permissionId`, `effect`),
    PRIMARY KEY (`platformRoleId`, `permissionId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `company_role_permissions` (
    `companyRoleId` CHAR(36) NOT NULL,
    `permissionId` CHAR(36) NOT NULL,
    `effect` ENUM('ALLOW', 'DENY') NOT NULL DEFAULT 'ALLOW',
    `conditions` JSON NULL,
    `assignedAt` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `assignedByUserId` CHAR(36) NULL,

    INDEX `company_role_permissions_permissionId_effect_idx`(`permissionId`, `effect`),
    PRIMARY KEY (`companyRoleId`, `permissionId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- CreateTable
CREATE TABLE `platform_settings` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `logoUrl` VARCHAR(500) NULL,
    `updatedAt` DATETIME(6) NOT NULL,
    `updatedByUserId` CHAR(36) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci;

-- AddForeignKey
ALTER TABLE `auth_sessions` ADD CONSTRAINT `auth_sessions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `password_reset_tokens` ADD CONSTRAINT `password_reset_tokens_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `login_events` ADD CONSTRAINT `login_events_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_members` ADD CONSTRAINT `platform_members_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_member_roles` ADD CONSTRAINT `platform_member_roles_platformMemberId_fkey` FOREIGN KEY (`platformMemberId`) REFERENCES `platform_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_member_roles` ADD CONSTRAINT `platform_member_roles_platformRoleId_fkey` FOREIGN KEY (`platformRoleId`) REFERENCES `platform_roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_prices` ADD CONSTRAINT `plan_prices_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_features` ADD CONSTRAINT `plan_features_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `plans`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `plan_features` ADD CONSTRAINT `plan_features_featureId_fkey` FOREIGN KEY (`featureId`) REFERENCES `features`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_industryId_fkey` FOREIGN KEY (`industryId`) REFERENCES `industries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `locations` ADD CONSTRAINT `locations_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `locations` ADD CONSTRAINT `locations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `categories` ADD CONSTRAINT `categories_parentCategoryId_fkey` FOREIGN KEY (`parentCategoryId`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `units` ADD CONSTRAINT `units_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `units` ADD CONSTRAINT `units_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `units` ADD CONSTRAINT `units_baseUnitId_fkey` FOREIGN KEY (`baseUnitId`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_baseUnitId_fkey` FOREIGN KEY (`baseUnitId`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variant_attributes` ADD CONSTRAINT `variant_attributes_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variant_attributes` ADD CONSTRAINT `variant_attributes_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `variant_attribute_values` ADD CONSTRAINT `variant_attribute_values_attributeId_fkey` FOREIGN KEY (`attributeId`) REFERENCES `variant_attributes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variants` ADD CONSTRAINT `product_variants_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variant_attribute_values` ADD CONSTRAINT `product_variant_attribute_values_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_variant_attribute_values` ADD CONSTRAINT `product_variant_attribute_values_attributeValueId_fkey` FOREIGN KEY (`attributeValueId`) REFERENCES `variant_attribute_values`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customers` ADD CONSTRAINT `customers_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `suppliers` ADD CONSTRAINT `suppliers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `suppliers` ADD CONSTRAINT `suppliers_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory` ADD CONSTRAINT `inventory_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory` ADD CONSTRAINT `inventory_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory` ADD CONSTRAINT `inventory_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory` ADD CONSTRAINT `inventory_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inventory` ADD CONSTRAINT `inventory_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_adjustments` ADD CONSTRAINT `stock_adjustments_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_adjustments` ADD CONSTRAINT `stock_adjustments_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_purchaseOrderId_fkey` FOREIGN KEY (`purchaseOrderId`) REFERENCES `purchase_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `goods_receipts` ADD CONSTRAINT `goods_receipts_purchaseOrderId_fkey` FOREIGN KEY (`purchaseOrderId`) REFERENCES `purchase_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_returns` ADD CONSTRAINT `purchase_returns_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_returns` ADD CONSTRAINT `purchase_returns_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_returns` ADD CONSTRAINT `purchase_returns_purchaseOrderId_fkey` FOREIGN KEY (`purchaseOrderId`) REFERENCES `purchase_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_fromLocationId_fkey` FOREIGN KEY (`fromLocationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_toLocationId_fkey` FOREIGN KEY (`toLocationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_transfers` ADD CONSTRAINT `stock_transfers_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_payable_ledger` ADD CONSTRAINT `supplier_payable_ledger_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_payable_ledger` ADD CONSTRAINT `supplier_payable_ledger_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `supplier_payable_ledger` ADD CONSTRAINT `supplier_payable_ledger_supplierId_fkey` FOREIGN KEY (`supplierId`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sales` ADD CONSTRAINT `sales_cashDrawerSessionId_fkey` FOREIGN KEY (`cashDrawerSessionId`) REFERENCES `cash_drawer_sessions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_variantId_fkey` FOREIGN KEY (`variantId`) REFERENCES `product_variants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_items` ADD CONSTRAINT `sale_items_unitId_fkey` FOREIGN KEY (`unitId`) REFERENCES `units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_payments` ADD CONSTRAINT `sale_payments_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sale_returns` ADD CONSTRAINT `sale_returns_saleId_fkey` FOREIGN KEY (`saleId`) REFERENCES `sales`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_due_ledger` ADD CONSTRAINT `customer_due_ledger_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_due_ledger` ADD CONSTRAINT `customer_due_ledger_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_due_ledger` ADD CONSTRAINT `customer_due_ledger_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_drawer_sessions` ADD CONSTRAINT `cash_drawer_sessions_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_drawer_sessions` ADD CONSTRAINT `cash_drawer_sessions_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cash_drawer_sessions` ADD CONSTRAINT `cash_drawer_sessions_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_settings` ADD CONSTRAINT `company_settings_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_settings` ADD CONSTRAINT `company_settings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_members` ADD CONSTRAINT `company_members_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_members` ADD CONSTRAINT `company_members_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_members` ADD CONSTRAINT `company_members_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_roles` ADD CONSTRAINT `company_roles_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_roles` ADD CONSTRAINT `company_roles_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_roles` ADD CONSTRAINT `company_member_roles_companyMemberId_fkey` FOREIGN KEY (`companyMemberId`) REFERENCES `company_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_roles` ADD CONSTRAINT `company_member_roles_companyRoleId_fkey` FOREIGN KEY (`companyRoleId`) REFERENCES `company_roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_scopes` ADD CONSTRAINT `company_member_scopes_companyMemberId_fkey` FOREIGN KEY (`companyMemberId`) REFERENCES `company_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_locations` ADD CONSTRAINT `company_member_locations_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_locations` ADD CONSTRAINT `company_member_locations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_locations` ADD CONSTRAINT `company_member_locations_companyMemberId_fkey` FOREIGN KEY (`companyMemberId`) REFERENCES `company_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_member_locations` ADD CONSTRAINT `company_member_locations_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_locationId_fkey` FOREIGN KEY (`locationId`) REFERENCES `locations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_ownerships` ADD CONSTRAINT `company_ownerships_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_ownerships` ADD CONSTRAINT `company_ownerships_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_ownerships` ADD CONSTRAINT `company_ownerships_companyMemberId_fkey` FOREIGN KEY (`companyMemberId`) REFERENCES `company_members`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_ownerships` ADD CONSTRAINT `company_ownerships_assignedByUserId_fkey` FOREIGN KEY (`assignedByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscriptions` ADD CONSTRAINT `subscriptions_planId_fkey` FOREIGN KEY (`planId`) REFERENCES `plans`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billings` ADD CONSTRAINT `billings_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billings` ADD CONSTRAINT `billings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billings` ADD CONSTRAINT `billings_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `billing_attempts` ADD CONSTRAINT `billing_attempts_billingId_fkey` FOREIGN KEY (`billingId`) REFERENCES `billings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invoices` ADD CONSTRAINT `invoices_billingId_fkey` FOREIGN KEY (`billingId`) REFERENCES `billings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `invoices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `subscription_events` ADD CONSTRAINT `subscription_events_subscriptionId_fkey` FOREIGN KEY (`subscriptionId`) REFERENCES `subscriptions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_invitedUserId_fkey` FOREIGN KEY (`invitedUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_sentByUserId_fkey` FOREIGN KEY (`sentByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actorUserId_fkey` FOREIGN KEY (`actorUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_role_permissions` ADD CONSTRAINT `platform_role_permissions_platformRoleId_fkey` FOREIGN KEY (`platformRoleId`) REFERENCES `platform_roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_role_permissions` ADD CONSTRAINT `platform_role_permissions_permissionId_fkey` FOREIGN KEY (`permissionId`) REFERENCES `permissions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_role_permissions` ADD CONSTRAINT `company_role_permissions_companyRoleId_fkey` FOREIGN KEY (`companyRoleId`) REFERENCES `company_roles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_role_permissions` ADD CONSTRAINT `company_role_permissions_permissionId_fkey` FOREIGN KEY (`permissionId`) REFERENCES `permissions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `platform_settings` ADD CONSTRAINT `platform_settings_updatedByUserId_fkey` FOREIGN KEY (`updatedByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- Uniqueness rules Prisma's schema language cannot express (MySQL has no
-- partial indexes). Each one is a functional unique index; MySQL lets any
-- number of rows share NULL in a unique index, which is what makes the
-- "only when ..." part work.
-- ---------------------------------------------------------------------------

-- A cashier may have any number of CLOSED sessions, but at most one OPEN one.
CREATE UNIQUE INDEX `cash_drawer_sessions_one_open_per_cashier` ON `cash_drawer_sessions`(`tenantId`, `companyId`, ((CASE WHEN `status` = 'OPEN' THEN `cashierId` END)));

-- One inventory row per product (or per product variant) per location.
-- A product without variants has variantId NULL; COALESCE folds that to ''
-- so two NULL rows still collide.
CREATE UNIQUE INDEX `inventory_location_product_variant_unique` ON `inventory`(`tenantId`, `companyId`, `locationId`, `productId`, ((COALESCE(`variantId`, ''))));

-- A sale's idempotency key is unique within its company (NULL keys are ignored).
CREATE UNIQUE INDEX `sale_idempotency_key_unique` ON `sales`(`tenantId`, `companyId`, `idempotencyKey`);
