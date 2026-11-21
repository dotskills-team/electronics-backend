import { COMPANY_PERMISSIONS } from './permission.constants';

/**
 * Plain constants (no Nest/Prisma imports) so both the API's
 * `CompanyRbacService.bootstrap()` and the database seed
 * (`prisma/seeds/seed-electronics-company.ts`, which runs outside Nest and cannot
 * import services) define the default company roles from ONE place.
 */
export const COMPANY_PERMISSION_CODES = Object.values(COMPANY_PERMISSIONS);

export const DEFAULT_COMPANY_ROLES = [
  {
    code: 'COMPANY_OWNER',
    name: 'Company Owner',
    permissions: COMPANY_PERMISSION_CODES,
  },
  {
    code: 'COMPANY_ADMIN',
    name: 'Company Admin',
    permissions: COMPANY_PERMISSION_CODES,
  },
  {
    // Production-readiness role curation (design doc Section ৮'s
    // Owner/Branch-Manager/Cashier table) — Manager gets nearly every
    // Business Ops permission; SETTINGS_UPDATE and Location/Branch-scoped
    // restriction are the only two deliberate boundaries kept out of this
    // pass (see the plan's own flags), a Company Owner can add either
    // individually via the existing "Manage permissions" screen.
    code: 'MANAGER',
    name: 'Manager',
    permissions: [
      COMPANY_PERMISSIONS.RBAC_READ,
      COMPANY_PERMISSIONS.MEMBER_READ,
      COMPANY_PERMISSIONS.MEMBER_CREATE,
      COMPANY_PERMISSIONS.MEMBER_UPDATE,
      COMPANY_PERMISSIONS.MEMBER_ROLE_ASSIGN,
      COMPANY_PERMISSIONS.MEMBER_SCOPE_ASSIGN,
      COMPANY_PERMISSIONS.LOCATION_READ,
      COMPANY_PERMISSIONS.LOCATION_CREATE,
      COMPANY_PERMISSIONS.LOCATION_UPDATE,
      COMPANY_PERMISSIONS.CATEGORY_READ,
      COMPANY_PERMISSIONS.CATEGORY_CREATE,
      COMPANY_PERMISSIONS.CATEGORY_UPDATE,
      COMPANY_PERMISSIONS.UNIT_READ,
      COMPANY_PERMISSIONS.UNIT_CREATE,
      COMPANY_PERMISSIONS.UNIT_UPDATE,
      COMPANY_PERMISSIONS.PRODUCT_READ,
      COMPANY_PERMISSIONS.PRODUCT_CREATE,
      COMPANY_PERMISSIONS.PRODUCT_UPDATE,
      COMPANY_PERMISSIONS.PRODUCT_BULK_IMPORT,
      COMPANY_PERMISSIONS.CUSTOMER_READ,
      COMPANY_PERMISSIONS.CUSTOMER_CREATE,
      COMPANY_PERMISSIONS.CUSTOMER_UPDATE,
      COMPANY_PERMISSIONS.SUPPLIER_READ,
      COMPANY_PERMISSIONS.SUPPLIER_CREATE,
      COMPANY_PERMISSIONS.SUPPLIER_UPDATE,
      // SETTINGS_UPDATE deliberately excluded — company-wide toggles
      // (tax/multi-unit/etc.) are a structural decision, kept Owner-only.
      COMPANY_PERMISSIONS.SETTINGS_READ,
      COMPANY_PERMISSIONS.PURCHASE_ORDER_READ,
      COMPANY_PERMISSIONS.PURCHASE_ORDER_CREATE,
      COMPANY_PERMISSIONS.PURCHASE_ORDER_UPDATE,
      COMPANY_PERMISSIONS.PURCHASE_ORDER_CANCEL,
      COMPANY_PERMISSIONS.PURCHASE_ORDER_RECEIVE,
      COMPANY_PERMISSIONS.PURCHASE_RETURN_READ,
      COMPANY_PERMISSIONS.PURCHASE_RETURN_CREATE,
      COMPANY_PERMISSIONS.STOCK_TRANSFER_READ,
      COMPANY_PERMISSIONS.STOCK_TRANSFER_CREATE,
      COMPANY_PERMISSIONS.STOCK_TRANSFER_DISPATCH,
      COMPANY_PERMISSIONS.STOCK_TRANSFER_RECEIVE,
      COMPANY_PERMISSIONS.SUPPLIER_PAYMENT_READ,
      COMPANY_PERMISSIONS.SUPPLIER_PAYMENT_CREATE,
      COMPANY_PERMISSIONS.SALE_READ,
      COMPANY_PERMISSIONS.SALE_CREATE,
      // Void/Return — Owner/Manager trust tier (design doc Section ৫.৫):
      // a Cashier who could both take cash and Void could pocket the cash
      // and erase the transaction, with stock reversal hiding it even
      // from a physical count.
      COMPANY_PERMISSIONS.SALE_VOID,
      COMPANY_PERMISSIONS.SALE_RETURN_READ,
      COMPANY_PERMISSIONS.SALE_RETURN_CREATE,
      COMPANY_PERMISSIONS.CUSTOMER_PAYMENT_READ,
      COMPANY_PERMISSIONS.CUSTOMER_PAYMENT_CREATE,
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_READ,
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_OPEN,
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_CLOSE,
      // Lets a Manager view/close a session a Cashier forgot to close —
      // see cash-drawer.service.ts's ownership-scoping logic.
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_MANAGE_ALL,
      COMPANY_PERMISSIONS.REPORT_READ,
      COMPANY_PERMISSIONS.PROFIT_REPORT_READ,
      COMPANY_PERMISSIONS.STOCK_ADJUSTMENT_READ,
      COMPANY_PERMISSIONS.STOCK_ADJUSTMENT_CREATE,
    ],
  },
  {
    // Renamed from STAFF (see the migration script) — a POS-focused,
    // deliberately narrow role. No RBAC_READ (a Cashier doesn't need to
    // see the company's role/member list), no Void/Return, no Purchase/
    // Stock-Transfer/Stock-Adjustment/Report access at all.
    code: 'CASHIER',
    name: 'Cashier',
    permissions: [
      COMPANY_PERMISSIONS.SALE_READ,
      COMPANY_PERMISSIONS.SALE_CREATE,
      // Cash Drawer READ/OPEN/CLOSE, but never MANAGE_ALL — scoped in the
      // service layer to only this cashier's own session.
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_READ,
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_OPEN,
      COMPANY_PERMISSIONS.CASH_DRAWER_SESSION_CLOSE,
      COMPANY_PERMISSIONS.PRODUCT_READ,
      COMPANY_PERMISSIONS.CUSTOMER_READ,
      // Not in the original ask, but structurally required — POS and Cash
      // Drawer both need a Location selector to function at all.
      COMPANY_PERMISSIONS.LOCATION_READ,
    ],
  },
] as const;
