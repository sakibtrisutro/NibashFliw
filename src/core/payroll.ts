import { recordPropertyExpense } from './accounting';
import type { NibashDatabase, PaymentMethod } from './types';

type DB = NibashDatabase & Record<string, any>;
type StaffInput = {
  fullName: string;
  phone?: string;
  role: string;
  salaryType?: 'monthly' | 'daily';
  baseSalaryPaisa: number;
  joiningDate?: string;
  nidMasked?: string;
  nidEncrypted?: unknown;
  propertyId?: string;
};
type AssignmentInput = {
  propertyId: string;
  allocationType?: 'percentage' | 'fixed';
  allocationValue?: number;
  startDate: string;
};

const makeId = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

const arrays = (db: DB) => ({
  staff: db.staff || [],
  staffAssignments: db.staffAssignments || [],
  staffAdvances: db.staffAdvances || [],
  payrollRecords: db.payrollRecords || [],
  payrollPayments: db.payrollPayments || [],
});

function validMoney(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} সঠিক নয়`);
}

export function addStaff(dbInput: NibashDatabase, input: StaffInput): { db: NibashDatabase; staff: any } {
  const db = dbInput as DB;
  const name = input.fullName.trim();
  if (!name) throw new Error('কর্মচারীর নাম লিখুন');
  validMoney(input.baseSalaryPaisa, 'বেতন');
  if (input.baseSalaryPaisa <= 0) throw new Error('বেতন শূন্যের বেশি হতে হবে');

  const staff = {
    id: makeId('staff'),
    ownerId: db.owner.id,
    fullName: name,
    phone: (input.phone || '').trim(),
    role: input.role,
    salaryType: input.salaryType || 'monthly',
    baseSalaryPaisa: input.baseSalaryPaisa,
    monthlySalaryPaisa: input.baseSalaryPaisa,
    joiningDate: input.joiningDate || new Date().toISOString().slice(0, 10),
    nidMasked: input.nidMasked,
    nidEncrypted: input.nidEncrypted,
    status: 'active',
    createdAt: new Date().toISOString(),
  };

  let next: DB = { ...db, staff: [staff, ...arrays(db).staff] };
  if (input.propertyId) {
    next = setStaffPropertyAssignments(next as NibashDatabase, staff.id, [{
      propertyId: input.propertyId,
      allocationType: 'percentage',
      allocationValue: 100,
      startDate: staff.joiningDate,
    }]) as DB;
  }
  return { db: next as NibashDatabase, staff };
}

export function setStaffPropertyAssignments(
  dbInput: NibashDatabase,
  staffId: string,
  assignments: AssignmentInput[],
): NibashDatabase {
  const db = dbInput as DB;
  if (!arrays(db).staff.some((s: any) => s.id === staffId)) throw new Error('কর্মচারী পাওয়া যায়নি');
  for (const a of assignments) {
    if (!db.properties.some((p: any) => p.id === a.propertyId)) throw new Error('বাড়ি পাওয়া যায়নি');
    if (a.allocationType === 'percentage' && (a.allocationValue ?? 100) > 100) {
      throw new Error('দায়িত্বের হার ১০০% এর বেশি হতে পারে না');
    }
  }
  const keep = arrays(db).staffAssignments.filter((a: any) => a.staffId !== staffId);
  const added = assignments.map(a => ({
    id: makeId('staffas'),
    staffId,
    propertyId: a.propertyId,
    allocationType: a.allocationType || 'percentage',
    allocationValue: a.allocationValue ?? 100,
    startDate: a.startDate,
    createdAt: new Date().toISOString(),
  }));
  return { ...db, staffAssignments: [...keep, ...added] } as NibashDatabase;
}

export function terminateStaff(dbInput: NibashDatabase, staffId: string, effectiveDate: string): NibashDatabase {
  const db = dbInput as DB;
  if (!arrays(db).staff.some((s: any) => s.id === staffId)) throw new Error('কর্মচারী পাওয়া যায়নি');
  return {
    ...db,
    staff: arrays(db).staff.map((s: any) =>
      s.id === staffId ? { ...s, status: 'former', terminationDate: effectiveDate } : s),
  } as NibashDatabase;
}

export function getStaffPendingAdvancePaisa(dbInput: NibashDatabase, staffId: string): number {
  const db = dbInput as DB;
  return arrays(db).staffAdvances
    .filter((a: any) => a.staffId === staffId && a.status !== 'reversed')
    .reduce((sum: number, a: any) => sum + Math.max(0, a.amountPaisa - (a.appliedPaisa || 0)), 0);
}

export function recordStaffAdvance(
  dbInput: NibashDatabase,
  input: { staffId: string; amountPaisa: number; effectiveDate: string; method: PaymentMethod },
): NibashDatabase {
  const db = dbInput as DB;
  if (!arrays(db).staff.some((s: any) => s.id === input.staffId && s.status === 'active')) {
    throw new Error('সক্রিয় কর্মচারী পাওয়া যায়নি');
  }
  if (!Number.isSafeInteger(input.amountPaisa) || input.amountPaisa <= 0) throw new Error('অগ্রিমের টাকা সঠিক নয়');

  const advance = {
    id: makeId('sadv'),
    staffId: input.staffId,
    amountPaisa: input.amountPaisa,
    appliedPaisa: 0,
    effectiveDate: input.effectiveDate,
    method: input.method,
    status: 'posted',
    createdAt: new Date().toISOString(),
  };
  const staff = arrays(db).staff.find((s: any) => s.id === input.staffId);
  const assignment = arrays(db).staffAssignments.find((a: any) => a.staffId === input.staffId);
  const next = { ...db, staffAdvances: [advance, ...arrays(db).staffAdvances] } as NibashDatabase;
  return recordPropertyExpense(next, {
    propertyId: assignment?.propertyId,
    category: 'staff_advance',
    payee: `${staff.fullName} — বেতন অগ্রিম`,
    expenseDate: input.effectiveDate,
    amountPaisa: input.amountPaisa,
    method: input.method,
    notes: `Staff advance ID: ${advance.id}`,
  });
}

export function generateMonthlyPayroll(
  dbInput: NibashDatabase,
  input: { staffId: string; periodStart: string; periodEnd: string; bonusPaisa?: number; deductionPaisa?: number },
): { db: NibashDatabase; record: any; duplicateIgnored: boolean } {
  const db = dbInput as DB;
  const state = arrays(db);
  const staff = state.staff.find((s: any) => s.id === input.staffId);
  if (!staff) throw new Error('কর্মচারী পাওয়া যায়নি');
  if (staff.status !== 'active') throw new Error('অব্যাহতিপ্রাপ্ত কর্মচারীর নতুন বেতন শিট করা যাবে না');

  const duplicate = state.payrollRecords.find((r: any) =>
    r.staffId === input.staffId && r.periodStart === input.periodStart && r.periodEnd === input.periodEnd && r.status !== 'void');
  if (duplicate) return { db: dbInput, record: duplicate, duplicateIgnored: true };

  const bonus = input.bonusPaisa || 0;
  const deduction = input.deductionPaisa || 0;
  validMoney(bonus, 'বোনাস');
  validMoney(deduction, 'কর্তন');

  let remaining = getStaffPendingAdvancePaisa(dbInput, input.staffId);
  let applied = 0;
  const advances = state.staffAdvances.map((a: any) => {
    if (a.staffId !== input.staffId || a.status === 'reversed' || remaining <= 0) return a;
    const outstanding = Math.max(0, a.amountPaisa - (a.appliedPaisa || 0));
    const take = Math.min(outstanding, remaining);
    if (!take) return a;
    remaining -= take;
    applied += take;
    return { ...a, appliedPaisa: (a.appliedPaisa || 0) + take };
  });

  const base = staff.baseSalaryPaisa ?? staff.monthlySalaryPaisa ?? 0;
  const net = Math.max(0, base + bonus - deduction - applied);
  const record = {
    id: makeId('payroll'),
    staffId: input.staffId,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    baseAmountPaisa: base,
    bonusPaisa: bonus,
    overtimePaisa: 0,
    deductionPaisa: deduction,
    advanceAppliedPaisa: applied,
    netDuePaisa: net,
    paidAmountPaisa: 0,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  return {
    db: { ...db, staffAdvances: advances, payrollRecords: [record, ...state.payrollRecords] } as NibashDatabase,
    record,
    duplicateIgnored: false,
  };
}

export function recordPayrollPayment(
  dbInput: NibashDatabase,
  input: { payrollRecordId: string; amountPaisa: number; paymentDate: string; method: PaymentMethod; idempotencyKey: string },
): { db: NibashDatabase; payment: any } {
  const db = dbInput as DB;
  const state = arrays(db);
  const record = state.payrollRecords.find((r: any) => r.id === input.payrollRecordId);
  if (!record || record.status === 'void') throw new Error('বেতন শিট পাওয়া যায়নি');
  if (!Number.isSafeInteger(input.amountPaisa) || input.amountPaisa <= 0) throw new Error('প্রদানের টাকা সঠিক নয়');
  if (state.payrollPayments.some((p: any) => p.idempotencyKey === input.idempotencyKey)) {
    throw new Error('এই বেতন প্রদানটি আগেই নথিভুক্ত হয়েছে');
  }
  const remaining = Math.max(0, record.netDuePaisa - record.paidAmountPaisa);
  if (input.amountPaisa > remaining) throw new Error('বাকি বেতনের চেয়ে বেশি দেওয়া যাবে না');

  const staff = state.staff.find((s: any) => s.id === record.staffId);
  const assignment = state.staffAssignments.find((a: any) => a.staffId === record.staffId);
  const payment = {
    id: makeId('ppay'),
    staffId: record.staffId,
    payrollRecordId: record.id,
    amountPaisa: input.amountPaisa,
    paymentDate: input.paymentDate,
    method: input.method,
    idempotencyKey: input.idempotencyKey,
    status: 'posted',
    createdAt: new Date().toISOString(),
  };
  let next: NibashDatabase = {
    ...db,
    payrollPayments: [payment, ...state.payrollPayments],
    payrollRecords: state.payrollRecords.map((r: any) => r.id === record.id
      ? { ...r, paidAmountPaisa: r.paidAmountPaisa + input.amountPaisa,
          status: r.paidAmountPaisa + input.amountPaisa >= r.netDuePaisa ? 'paid' : 'partial' }
      : r),
  };
  next = recordPropertyExpense(next, {
    propertyId: assignment?.propertyId,
    category: 'staff_salary',
    payee: staff?.fullName || 'Staff salary',
    expenseDate: input.paymentDate,
    amountPaisa: input.amountPaisa,
    method: input.method,
    notes: `Payroll payment ID: ${payment.id}`,
  });
  const latestExpense = next.expenses[0];
  payment.expenseId = latestExpense?.id;
  return { db: next, payment };
}

export function reversePayrollPayment(dbInput: NibashDatabase, paymentId: string): NibashDatabase {
  const db = dbInput as DB;
  const state = arrays(db);
  const payment = state.payrollPayments.find((p: any) => p.id === paymentId);
  if (!payment || payment.status !== 'posted') throw new Error('সক্রিয় বেতন প্রদান পাওয়া যায়নি');
  const record = state.payrollRecords.find((r: any) => r.id === payment.payrollRecordId);
  if (!record) throw new Error('সংশ্লিষ্ট বেতন শিট পাওয়া যায়নি');

  const expenses = (db.expenses || []).map((e: any) =>
    e.id === payment.expenseId ? { ...e, status: 'reversed' } : e);
  const payrollPayments = state.payrollPayments.map((p: any) =>
    p.id === paymentId ? { ...p, status: 'reversed', reversedAt: new Date().toISOString() } : p);
  const paid = Math.max(0, record.paidAmountPaisa - payment.amountPaisa);
  const payrollRecords = state.payrollRecords.map((r: any) => r.id === record.id
    ? { ...r, paidAmountPaisa: paid, status: paid >= r.netDuePaisa ? 'paid' : paid > 0 ? 'partial' : 'open' }
    : r);
  return { ...db, expenses, payrollPayments, payrollRecords } as NibashDatabase;
}
