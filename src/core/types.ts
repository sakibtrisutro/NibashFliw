export type AppLanguage = 'bn' | 'en';

export type PaymentMethod =
  | 'cash'
  | 'bKash'
  | 'Nagad'
  | 'Rocket'
  | 'bank'
  | 'cheque'
  | 'other';

export interface OwnerProfile {
  id: string;
  displayName: string;
  phone: string;
  preferredLanguage: AppLanguage;
  currencyCode: 'BDT';
  timezone: 'Asia/Dhaka';
  defaultDueDay: number;
  pinHash?: string;
  reducedMotion: boolean;
  lastBackupAt?: string;
  logoDataUrl?: string;
  showTestingReset?: boolean;
  createdAt: string;
}

export interface Property {
  id: string;
  ownerId: string;
  name: string;
  area: string;
  addressLine: string;
  propertyType: 'residential' | 'commercial' | 'mixed';
  notes: string;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface Unit {
  id: string;
  propertyId: string;
  unitCode: string;
  floorLabel: string;
  unitType: 'flat' | 'shop' | 'parking' | 'other';
  status: 'vacant' | 'occupied' | 'archived';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Tenant {
  id: string;
  ownerId: string;
  fullName: string;
  phone: string;
  address: string;
  occupation: string;
  nidMasked?: string;
  nidEncrypted?: {
    ivBase64: string;
    ciphertextBase64: string;
  };
  photoDataUrl?: string;
  notes: string;
  status: 'active' | 'former';
  createdAt: string;
  updatedAt: string;
}

export interface Lease {
  id: string;
  unitId: string;
  tenantId: string;
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  monthlyRentPaisa: number; // integer poisha
  rentDueDay: number; // 1..28/31
  securityDepositPaisa: number; // integer poisha
  status: 'active' | 'ended';
  termsNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface RentRevision {
  id: string;
  leaseId: string;
  effectiveDate: string; // YYYY-MM-DD
  oldRentPaisa: number;
  newRentPaisa: number;
  reason: string;
  createdAt: string;
}

export type ChargeType = 'rent' | 'opening_arrears' | 'other';
export type ChargeStatus = 'open' | 'partially_paid' | 'paid' | 'void';

export interface Charge {
  id: string;
  ownerId: string;
  propertyId: string;
  unitId: string;
  tenantId: string;
  leaseId?: string;
  chargeType: ChargeType;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  amountPaisa: number; // integer poisha
  status: ChargeStatus;
  label?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  ownerId: string;
  tenantId: string;
  paymentDirection: 'inflow' | 'outflow';
  paymentDate: string; // YYYY-MM-DD
  amountPaisa: number; // integer poisha
  method: PaymentMethod;
  reference?: string;
  notes: string;
  status: 'posted' | 'reversed';
  reversedAt?: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface PaymentAllocation {
  id: string;
  paymentId: string;
  chargeId: string;
  allocatedAmountPaisa: number; // integer poisha
  createdAt: string;
}

export interface AdvanceCreditEntry {
  id: string;
  ownerId: string;
  tenantId: string;
  leaseId?: string;
  entryType: 'advance_received' | 'advance_applied' | 'refund' | 'reversal';
  amountPaisa: number; // positive integer poisha
  effectiveDate: string; // YYYY-MM-DD
  sourcePaymentId?: string;
  relatedChargeId?: string;
  notes: string;
  createdAt: string;
}

export interface SecurityDepositEntry {
  id: string;
  ownerId: string;
  leaseId: string;
  tenantId: string;
  entryType: 'received' | 'refund' | 'deduction' | 'reversal';
  amountPaisa: number; // positive integer poisha
  effectiveDate: string; // YYYY-MM-DD
  method?: PaymentMethod;
  notes: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface FinancialAdjustment {
  id: string;
  ownerId: string;
  chargeId: string;
  amountPaisa: number; // signed integer poisha
  reason: string;
  effectiveDate: string; // YYYY-MM-DD
  createdAt: string;
}

export interface Expense {
  id: string;
  ownerId: string;
  propertyId?: string;
  category: string;
  payee: string;
  expenseDate: string; // YYYY-MM-DD
  amountPaisa: number; // integer poisha
  method: PaymentMethod;
  notes: string;
  status: 'posted' | 'reversed';
  createdAt: string;
}

export interface PersonalLoan {
  id: string;
  ownerId: string;
  personName: string;
  phone: string;
  principalPaisa: number; // integer poisha
  givenDate: string; // YYYY-MM-DD
  notes: string;
  status: 'open' | 'settled' | 'archived';
  createdAt: string;
}

export interface LoanRepayment {
  id: string;
  ownerId: string;
  loanId: string;
  amountPaisa: number; // integer poisha
  repaymentDate: string; // YYYY-MM-DD
  method: PaymentMethod;
  notes: string;
  status: 'posted' | 'reversed';
  idempotencyKey: string;
  createdAt: string;
}

export interface EncryptedDocument {
  id: string;
  ownerId: string;
  entityType: 'tenant' | 'property' | 'lease' | 'expense';
  entityId: string;
  category: 'nid' | 'agreement' | 'receipt' | 'other';
  displayName: string;
  mimeType: string;
  fileSizeBytes: number;
  ivBase64: string;
  ciphertextBase64: string;
  contentHash: string;
  createdAt: string;
  deletedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  ownerId: string;
  entityType: string;
  entityId: string;
  action: 'created' | 'updated' | 'archived' | 'reversed' | 'restored' | 'deleted' | 'cleared_all';
  timestamp: string;
  summary: string;
}

export interface NibashDatabase {
  schemaVersion: 1;
  owner: OwnerProfile;
  properties: Property[];
  units: Unit[];
  tenants: Tenant[];
  leases: Lease[];
  rentRevisions: RentRevision[];
  charges: Charge[];
  payments: Payment[];
  paymentAllocations: PaymentAllocation[];
  advanceEntries: AdvanceCreditEntry[];
  depositEntries: SecurityDepositEntry[];
  adjustments: FinancialAdjustment[];
  expenses: Expense[];
  loans: PersonalLoan[];
  loanRepayments: LoanRepayment[];
  documents: EncryptedDocument[];
  auditLog: AuditLogEntry[];
}
