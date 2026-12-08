export type UserRole =
  | 'Super Administrator'
  | 'General Manager'
  | 'Accountant'
  | 'Sales Manager'
  | 'Cashier / Sales Staff'
  | 'Inventory Manager'
  | 'Stock Keeper'
  | 'Human Resource Manager'
  | 'HR Staff'
  | 'Customer Support'
  | 'Operations Manager'
  | 'Receptionist'
  | string;

export type PermissionKey =
  | 'dashboard'
  | 'sales'
  | 'orders'
  | 'payments'
  | 'expenses'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'suppliers'
  | 'reports'
  | 'scanner'
  | 'staff'
  | 'branches'
  | 'audit'
  | 'settings'
  | 'discounts'
  | 'sms'
  | 'tasks';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'export'
  | 'print'
  | 'manage';

export type UserStatus = 'Active' | 'Suspended' | 'Disabled' | 'Terminated' | 'Inactive';

export interface Department {
  id: string;
  businessId?: string;
  name: string;
  code: string;
  description?: string;
  headOfDepartment?: string;
  staffCount?: number;
}

export interface CustomRole {
  id: string;
  businessId?: string;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: PermissionKey[];
  actionPermissions?: Record<string, PermissionAction[]>;
  createdAt: string;
  updatedAt: string;
}

export interface LoginHistoryEntry {
  id: string;
  businessId?: string;
  userId?: string;
  userName?: string;
  email: string;
  timestamp: string;
  ip?: string;
  userAgent?: string;
  device?: string;
  status: 'Success' | 'Failed';
  failureReason?: string;
}

export interface StaffTask {
  id: string;
  businessId?: string;
  branchId?: string;
  assignedToId: string;
  assignedToName: string;
  createdById: string;
  createdByName: string;
  title: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  status: 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
  dueDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  businessId?: string;
  name: string;
  code: string;
  city: string;
  address: string;
  phone: string;
  managerName?: string;
  isHeadquarters: boolean;
  status: 'Active' | 'Inactive';
}

export interface User {
  id: string;
  uid?: string;
  businessId?: string;
  organizationId?: string;
  email: string;
  username?: string;
  password?: string;
  name: string;
  role: UserRole;
  active: boolean;
  status?: UserStatus;
  department?: string;
  jobTitle?: string;
  branchId?: string;
  phone?: string;
  permissions?: PermissionKey[];
  actionPermissions?: Record<string, PermissionAction[]>;
  roles?: string[];
  mustChangePassword?: boolean;
  firstLoginCompleted?: boolean;
  canEditProfile?: boolean;
  canChangePassword?: boolean;
  canChangeEmail?: boolean;
  authProvider?: 'supabase' | 'firebase' | 'cloud' | 'local';
  firebaseUid?: string;
  supabaseUid?: string;
  createdBy?: string;
  lastLoginAt?: string;
  lastLoginIp?: string;
  createdAt: string;
  updatedAt?: string;
  emailVerified?: boolean;
  emailVerifiedAt?: string;
}

export interface AuthSecurityToken {
  id: string;
  userId: string;
  email: string;
  type: 'email_verification' | 'password_reset' | 'sms_otp';
  tokenHash: string; // SHA-256 hash of token (plaintext never stored)
  expiresAt: string; // ISO timestamp
  createdAt: string;
  usedAt?: string;
  revoked?: boolean;
  metadata?: Record<string, any>;
}

export interface Customer {
  id: string;
  businessId?: string;
  branchId?: string;
  number: string; // e.g. CUS-0001
  name: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  tinNumber?: string;
  country?: string;
  status: 'Active' | 'Inactive';
  loyaltyPoints?: number;
  creditLimit?: number;
  creditBalance?: number;
  totalSpent?: number;
  lastPurchaseAt?: string;
  notes?: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  businessId?: string;
  number: string; // e.g. SUP-0001
  company: string;
  contact?: string;
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  taxInfo?: string;
  status: 'Active' | 'Inactive';
  notes?: string;
  createdAt: string;
}

export interface Category {
  id: string;
  businessId?: string;
  name: string;
  nameSw?: string;
  description?: string;
}

export interface Product {
  id: string;
  businessId?: string;
  code: string; // e.g. PRD-0001
  name: string;
  sku: string;
  barcode?: string;
  qr_code_data?: string;
  categoryId: string;
  branchId?: string;
  description?: string;
  purchasePrice: number; // Cost in TZS
  sellingPrice: number;  // Price in TZS
  quantity: number;
  minStock: number;
  supplierId: string;
  unit: string;
  status: 'Active' | 'Inactive';
  imageUrl?: string;
  createdAt: string;
}

export type InventoryMovementType = 'STOCK_IN' | 'SALE_OUT' | 'ADJUSTMENT' | 'RETURN_IN';

export interface InventoryTransaction {
  id: string;
  businessId?: string;
  productId: string;
  branchId?: string;
  type: InventoryMovementType;
  previousQty: number;
  newQty: number;
  user: string;
  date: string;
  notes?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  originalPrice?: number;
  discountType?: 'percent' | 'fixed' | 'none';
  discountValue?: number;
  itemDiscount?: number;
  finalPrice?: number;
}

export type OrderStatus = 'Draft' | 'Pending' | 'Processing' | 'Completed' | 'Cancelled' | 'Refunded';
export type PaymentStatus = 'Paid' | 'Pending' | 'Partial' | 'Refunded' | 'Pending Verification';
export type SaleSource = 'POS' | 'Manual Sale';
export type PaymentVerificationStatus = 'Confirmed' | 'Pending Verification' | 'Reconciled' | 'Failed';

export interface OrderPaymentSplit {
  method: string;
  amount: number;
  provider?: string;
  reference?: string;
  verificationStatus?: PaymentVerificationStatus;
}

export interface Order {
  id: string;
  businessId?: string;
  number: string; // e.g. ORD-0001
  branchId?: string;
  customerId?: string | null;
  status: OrderStatus;
  saleSource?: SaleSource;
  idempotencyKey?: string;
  items: OrderItem[];
  subtotal: number;
  tax: number;
  discount: number;
  loyaltyDiscount?: number;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  total: number;
  paymentMethod?: string;
  paymentStatus: PaymentStatus;
  cashTendered?: number;
  changeDue?: number;
  paymentsBreakdown?: OrderPaymentSplit[];
  efdReceiptNumber?: string;
  efdZNumber?: string;
  createdAt: string;
  notes?: string;
  cashierId?: string;
  cashierName?: string;
  refundedAt?: string;
  refundReason?: string;
  refundedBy?: string;
}

export interface Payment {
  id: string;
  businessId?: string;
  reference: string; // e.g. PAY-0001
  branchId?: string;
  amount: number;
  method: 'M-Pesa' | 'Tigo Pesa' | 'Mixx by Yas' | 'Airtel Money' | 'Halopesa' | 'Cash' | 'Bank' | 'Card' | 'Credit' | string;
  provider?: string;
  transactionReference?: string;
  customerId?: string | null;
  orderId?: string | null;
  status: 'Paid' | 'Pending' | 'Failed' | 'Refunded';
  verificationStatus?: PaymentVerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  cashierName?: string;
  splitGroupId?: string;
  date: string;
  notes?: string;
}

export interface Expense {
  id: string;
  businessId?: string;
  branchId?: string;
  category: 'Utilities' | 'Rent' | 'Salaries' | 'Supplies' | 'Marketing' | 'Logistics' | 'Taxes' | 'Other';
  amount: number;
  method: 'M-Pesa' | 'Tigo Pesa' | 'Cash' | 'Bank' | 'Card';
  description: string;
  date: string;
  status: 'Approved' | 'Pending' | 'Rejected';
  payee?: string;
  receiptNumber?: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  businessId?: string;
  branchId?: string;
  title: string;
  titleSw?: string;
  message: string;
  messageSw?: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
  linkPage?: string;
  entityId?: string;
}

export interface AuditLogItem {
  id: string;
  businessId?: string;
  organizationId?: string;
  branchId?: string;
  user: string;
  performedBy?: string;
  performedByUid?: string;
  targetUser?: string;
  targetUserUid?: string;
  action: string;
  module: string;
  recordId: string;
  description: string;
  details?: string;
  timestamp: string;
  ip: string;
}

export type DiscountApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled' | 'Expired';

export interface DiscountApprovalRequest {
  id: string;
  businessId?: string;
  branchId: string;
  cashierId: string;
  cashierName: string;
  productId: string;
  productName: string;
  originalPrice: number;
  quantity: number;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  discountAmount: number;
  finalPrice: number;
  status: DiscountApprovalStatus;
  rejectionReason?: string;
  approverId?: string;
  approverName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSettings {
  businessId?: string;
  businessName: string;
  businessEmail: string;
  businessPhone: string;
  businessAddress: string;
  city: string;
  country: string;
  traTin: string;
  traVrn: string;
  efdSerial: string;
  currency: string;
  currencySymbol: string;
  taxRate: number; // 18% in Tanzania
  taxLabel: string; // VAT
  vatEnabled: boolean;
  vatPricingType?: 'inclusive' | 'exclusive';
  maxCashierDiscountPercent?: number; // default 10%
  managerApprovalThresholdPercent?: number;
  timezone: string;
  dateFormat: string;
  businessLogo?: string;
}

export type SmsStatus = 'Sent' | 'Delivered' | 'Failed' | 'Pending';

export interface SmsLogItem {
  id: string;
  businessId?: string;
  branchId?: string;
  recipientPhone: string;
  recipientName?: string;
  message: string;
  segmentsCount: number;
  senderId: string;
  status: SmsStatus;
  providerResponse?: string;
  gatewayMessageId?: string;
  errorMessage?: string;
  initiatedByUserId: string;
  initiatedByUserName: string;
  createdAt: string;
}

export interface SmsSettings {
  businessId?: string;
  providerEndpoint: string;
  defaultSenderId: string;
  isConfigured: boolean;
  edgeFunctionUrl?: string;
  dailyLimit: number;
  monthlyLimit: number;
  allowBranchManagerSend: boolean;
  allowCashierSend: boolean;
  updatedAt?: string;
}

export interface ErpDatabase {
  branches: Branch[];
  users: User[];
  customers: Customer[];
  suppliers: Supplier[];
  categories: Category[];
  products: Product[];
  inventoryTransactions: InventoryTransaction[];
  orders: Order[];
  discountApprovals?: DiscountApprovalRequest[];
  payments: Payment[];
  expenses: Expense[];
  notifications: NotificationItem[];
  auditLogs: AuditLogItem[];
  roles?: CustomRole[];
  departments?: Department[];
  loginHistory?: LoginHistoryEntry[];
  tasks?: StaffTask[];
  smsLogs?: SmsLogItem[];
  smsSettings?: SmsSettings;
  settings: BusinessSettings;
  businessSettingsMap?: Record<string, BusinessSettings>;
  securityTokens?: AuthSecurityToken[];
}

export interface ProjectClient {
  id: string;
  businessId: string;
  branchId?: string;
  name: string;
  email: string;
  phone?: string;
  website?: string;
  address?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ErpProject {
  id: string;
  businessId: string;
  branchId?: string;
  title: string;
  status: 'Planning' | 'Active' | 'On Hold' | 'Completed' | 'Cancelled' | string;
  dueDate?: string;
  totalBudget?: number;
  clientId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectEmployee {
  id: string;
  businessId: string;
  branchId?: string;
  name: string;
  role: string;
  email?: string;
  hourlyRate?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectAssignment {
  id: string;
  businessId: string;
  branchId?: string;
  projectId: string;
  employeeId: string;
  roleOnProject: string;
  hoursAllocated?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectInvoice {
  id: string;
  businessId: string;
  branchId?: string;
  projectId: string;
  amount: number;
  issueDate: string;
  status: 'Draft' | 'Sent' | 'Paid' | 'Overdue' | 'Cancelled' | string;
  dueDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

