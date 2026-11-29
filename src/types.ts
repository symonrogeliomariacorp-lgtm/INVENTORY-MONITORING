export const INVENTORY_CATEGORIES = [
  'Refrigerator',
  'Aircon',
  'Washing Machine',
  'Smart TV',
  'Audio Video',
  'Small Appliances',
  'Gadgets',
  'Furnitures',
  'Others',
] as const;

export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number];

export type CurrencyCode = 'PHP' | 'USD';

export type UserRole = 'admin' | 'staff';

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
}

export interface UserSummary {
  id: string;
  username: string;
  role: UserRole;
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  brand: string;
  model: string;
  category: InventoryCategory;
  displayQty: number;
  stockQty: number;
  unitPrice: number;
  updatedAt: string;
  updatedBy: string;
}

export interface SaleRecord {
  id: string;
  itemId: string;
  brand: string;
  model: string;
  category: InventoryCategory;
  qtySold: number;
  unitPrice: number;
  totalAmount: number;
  source: 'stock' | 'display' | 'direct';
  soldBy: string;
  monthKey: string;
  timestamp: string;
}

export interface MonthlyReportSummary {
  monthKey: string;
  availableMonths: string[];
  totalUnitsSold: number;
  totalRevenue: number;
  transactionCount: number;
  categoryBreakdown: Array<{
    category: InventoryCategory;
    unitsSold: number;
    revenue: number;
  }>;
  brandBreakdown: Array<{
    brand: string;
    unitsSold: number;
    revenue: number;
  }>;
  monthlyTrend: Array<{
    monthKey: string;
    unitsSold: number;
    revenue: number;
  }>;
  transactions: SaleRecord[];
}

export interface BackupSnapshotMeta {
  id: string;
  createdAt: string;
  createdBy: string;
  note: string;
  itemCount: number;
  saleCount: number;
  totalInventoryValue: number;
  checksum: string;
}

export interface AuthStatusResponse {
  needsAdminSetup: boolean;
  envAdminConfigured: boolean;
}
