import type {
  AdvanceCreditEntry,
  Charge,
  Expense,
  Lease,
  LoanRepayment,
  NibashDatabase,
  Payment,
  PaymentAllocation,
  PaymentMethod,
  PersonalLoan,
  Property,
  RentRevision,
  SecurityDepositEntry,
  Tenant,
  Unit,
} from './types';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function monthBounds(yearMonth: string): { periodStart: string; periodEnd: string } {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    periodStart: `${yStr}-${mStr}-01`,
    periodEnd: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

function dueDateForMonth(yearMonth: string, rentDueDay: number): string {
  const [yStr, mStr] = yearMonth.split('-');
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const clamped = Math.max(1, Math.min(rentDueDay, lastDay));
  return `${yStr}-${mStr}-${String(clamped).padStart(2, '0')}`;
}

/**
 * Rule 9: One rent amount per calendar month.
 * The revision effective on or before that month's start applies to the whole month.
 * No mid-month proration.
 */
export function getEffectiveMonthlyRentPaisa(
  lease: Lease,
  revisions: RentRevision[],
  monthStartIso: string,
): number {
  const applicable = revisions
    .filter((r) => r.leaseId === lease.id && r.effectiveDate <= monthStartIso)
    .sort((a, b) => (a.effectiveDate < b.effectiveDate ? 1 : a.effectiveDate > b.effectiveDate ? -1 : 0));

  if (applicable.length > 0) {
    return applicable[0].newRentPaisa;
  }
  return lease.monthlyRentPaisa;
}

/**
 * Rule 10: Allocations are authoritative.
 * Charge balance = original + signed adjustments - active allocations - advance applied.
 */
export function getChargeRemainingPaisa(db: NibashDatabase, chargeId: string): number {
  const charge = db.charges.find((c) => c.id === chargeId);
  if (!charge || charge.status === 'void') {
    return 0;
  }

  const adjustmentsSum = db.adjustments
    .filter((a) => a.chargeId === chargeId)
    .reduce((acc, a) => acc + a.amountPaisa, 0);

  const postedPaymentIds = new Set(
    db.payments.filter((p) => p.status === 'posted').map((p) => p.id),
  );

  const allocatedSum = db.paymentAllocations
    .filter((al) => al.chargeId === chargeId && postedPaymentIds.has(al.paymentId))
    .reduce((acc, al) => acc + al.allocatedAmountPaisa, 0);

  const advanceAppliedSum = db.advanceEntries
    .filter((ae) => ae.relatedChargeId === chargeId && ae.entryType === 'advance_applied')
    .reduce((acc, ae) => acc + ae.amountPaisa, 0);

  return Math.max(0, charge.amountPaisa + adjustmentsSum - allocatedSum - advanceAppliedSum);
}

export function getChargePaidPaisa(db: NibashDatabase, chargeId: string): number {
  const charge = db.charges.find((c) => c.id === chargeId);
  if (!charge || charge.status === 'void') return 0;

  const postedPaymentIds = new Set(
    db.payments.filter((p) => p.status === 'posted').map((p) => p.id),
  );

  const cashAllocated = db.paymentAllocations
    .filter((al) => al.chargeId === chargeId && postedPaymentIds.has(al.paymentId))
    .reduce((acc, al) => acc + al.allocatedAmountPaisa, 0);

  const advanceApplied = db.advanceEntries
    .filter((ae) => ae.relatedChargeId === chargeId && ae.entryType === 'advance_applied')
    .reduce((acc, ae) => acc + ae.amountPaisa, 0);

  return cashAllocated + advanceApplied;
}

export function deriveChargeStatus(
  db: NibashDatabase,
  charge: Charge,
): Charge['status'] {
  if (charge.status === 'void') return 'void';
  const remaining = getChargeRemainingPaisa(db, charge.id);
  if (remaining === 0) return 'paid';
  const paid = getChargePaidPaisa(db, charge.id);
  if (paid > 0) return 'partially_paid';
  return 'open';
}

/**
 * Rule 5: Idempotent monthly rent charge generation (Bangladesh Prepaid Mode).
 * - Uniqueness applies to non-void generated rent charges for (leaseId, periodStart, periodEnd).
 * - Running twice produces zero duplicates.
 * - If the tenant holds available অগ্রিম credit, prepaid rent automatically applies from অগ্রিম.
 */
export function generateMonthlyRentCharges(
  db: NibashDatabase,
  yearMonth: string,
  issueDateIso: string = `${yearMonth}-01`,
): { db: NibashDatabase; createdCount: number } {
  const { periodStart, periodEnd } = monthBounds(yearMonth);
  const newCharges: Charge[] = [];
  const newAudit = [...db.auditLog];
  const newAdvanceEntries: AdvanceCreditEntry[] = [];

  // Track running advance balance per tenant across the batch
  const advanceTracker = new Map<string, number>();
  const getRemainingAdv = (tenantId: string) => {
    if (!advanceTracker.has(tenantId)) {
      advanceTracker.set(tenantId, getTenantAdvancePaisa(db, tenantId));
    }
    return advanceTracker.get(tenantId) ?? 0;
  };

  for (const lease of db.leases) {
    if (lease.status !== 'active') continue;
    if (lease.startDate > periodEnd) continue;
    if (lease.endDate && lease.endDate < periodStart) continue;

    const unit = db.units.find((u) => u.id === lease.unitId);
    if (!unit) continue;

    const alreadyExists = db.charges.some(
      (c) =>
        c.leaseId === lease.id &&
        c.chargeType === 'rent' &&
        c.periodStart === periodStart &&
        c.periodEnd === periodEnd &&
        c.status !== 'void',
    );
    if (alreadyExists) continue;

    const rentAmountPaisa = getEffectiveMonthlyRentPaisa(lease, db.rentRevisions, periodStart);
    const chargeId = makeId('chg');
    const availableAdv = getRemainingAdv(lease.tenantId);
    const applyAdv = Math.min(availableAdv, rentAmountPaisa);

    if (applyAdv > 0) {
      advanceTracker.set(lease.tenantId, availableAdv - applyAdv);
      newAdvanceEntries.push({
        id: makeId('adv'),
        ownerId: db.owner.id,
        tenantId: lease.tenantId,
        leaseId: lease.id,
        entryType: 'advance_applied',
        amountPaisa: applyAdv,
        effectiveDate: issueDateIso,
        relatedChargeId: chargeId,
        notes: 'প্রিপেইড ভাড়ায় অগ্রিম থেকে সমন্বয়',
        createdAt: new Date().toISOString(),
      });
    }

    const chargeStatus: Charge['status'] =
      applyAdv >= rentAmountPaisa ? 'paid' : applyAdv > 0 ? 'partially_paid' : 'open';

    const charge: Charge = {
      id: chargeId,
      ownerId: db.owner.id,
      propertyId: unit.propertyId,
      unitId: unit.id,
      tenantId: lease.tenantId,
      leaseId: lease.id,
      chargeType: 'rent',
      periodStart,
      periodEnd,
      issueDate: issueDateIso,
      dueDate: dueDateForMonth(yearMonth, lease.rentDueDay),
      amountPaisa: rentAmountPaisa,
      status: chargeStatus,
      createdAt: new Date().toISOString(),
    };
    newCharges.push(charge);
    newAudit.unshift({
      id: makeId('aud'),
      ownerId: db.owner.id,
      entityType: 'charge',
      entityId: charge.id,
      action: 'created',
      timestamp: new Date().toISOString(),
      summary:
        applyAdv > 0
          ? `প্রিপেইড মাসিক ভাড়া তৈরি ও অগ্রিম সমন্বয় (${yearMonth})`
          : `প্রিপেইড মাসিক ভাড়া তৈরি (${yearMonth})`,
    });
  }

  if (newCharges.length === 0) {
    return { db, createdCount: 0 };
  }

  return {
    db: {
      ...db,
      charges: [...db.charges, ...newCharges],
      advanceEntries: [...db.advanceEntries, ...newAdvanceEntries],
      auditLog: newAudit,
    },
    createdCount: newCharges.length,
  };
}

/**
 * Bangladesh Prepaid Tenant/Person Onboarding:
 * - Unit and monthly rent are OPTIONAL (supports adding people without forcing monthly rent).
 * - Upfront অগ্রিম (Advance) and জামানত (Security Deposit) can be recorded right at entry.
 * - When a lease has monthly rent and prepaidFirstMonth is enabled, generates current month's
 *   prepaid rent charge immediately and auto-applies available অগ্রিম.
 */
export function addTenantPrepaidOnboarding(
  db: NibashDatabase,
  input: {
    fullName: string;
    phone: string;
    occupation?: string;
    nidMasked?: string;
    nidEncrypted?: Tenant['nidEncrypted'];
    unitId?: string;
    monthlyRentPaisa?: number;
    rentDueDay?: number;
    advancePaisa?: number;
    securityDepositPaisa?: number;
    prepaidFirstMonth?: boolean;
    yearMonth: string;
    todayIso: string;
  },
): { db: NibashDatabase; tenant: Tenant } {
  const now = new Date().toISOString();
  const tenantId = makeId('ten');
  const newTenant: Tenant = {
    id: tenantId,
    ownerId: db.owner.id,
    fullName: input.fullName.trim(),
    phone: input.phone.trim(),
    address: '',
    occupation: input.occupation?.trim() ?? '',
    nidMasked: input.nidMasked,
    nidEncrypted: input.nidEncrypted,
    notes: '',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };

  let nextDb: NibashDatabase = {
    ...db,
    tenants: [newTenant, ...db.tenants],
  };

  let createdLease: Lease | undefined;
  const hasRentLease = Boolean(
    input.unitId && input.monthlyRentPaisa && input.monthlyRentPaisa > 0,
  );

  if (hasRentLease && input.unitId && input.monthlyRentPaisa) {
    const dueDay = Math.max(1, Math.min(28, input.rentDueDay ?? 5));
    createdLease = {
      id: makeId('lease'),
      unitId: input.unitId,
      tenantId,
      startDate: input.todayIso,
      monthlyRentPaisa: input.monthlyRentPaisa,
      rentDueDay: dueDay,
      securityDepositPaisa: input.securityDepositPaisa ?? 0,
      status: 'active',
      termsNotes: 'প্রিপেইড মাসিক ভাড়া চুক্তি',
      createdAt: now,
      updatedAt: now,
    };
    nextDb = {
      ...nextDb,
      leases: [createdLease, ...nextDb.leases],
      units: nextDb.units.map((u) =>
        u.id === input.unitId ? { ...u, status: 'occupied' as const, updatedAt: now } : u,
      ),
    };
  }

  if (input.advancePaisa && input.advancePaisa > 0) {
    const advEntry: AdvanceCreditEntry = {
      id: makeId('adv'),
      ownerId: db.owner.id,
      tenantId,
      leaseId: createdLease?.id,
      entryType: 'advance_received',
      amountPaisa: input.advancePaisa,
      effectiveDate: input.todayIso,
      notes: 'যোগ করার সময় অগ্রিম জমা',
      createdAt: now,
    };
    nextDb = {
      ...nextDb,
      advanceEntries: [...nextDb.advanceEntries, advEntry],
    };
  }

  if (createdLease && input.securityDepositPaisa && input.securityDepositPaisa > 0) {
    const depRes = recordSecurityDeposit(nextDb, {
      leaseId: createdLease.id,
      tenantId,
      amountPaisa: input.securityDepositPaisa,
      effectiveDate: input.todayIso,
      method: 'cash',
      notes: 'চুক্তি শুরুর জামানত',
      idempotencyKey: makeId('dep_onboard'),
    });
    nextDb = depRes.db;
  }

  if (createdLease && input.prepaidFirstMonth !== false) {
    const gen = generateMonthlyRentCharges(nextDb, input.yearMonth, input.todayIso);
    nextDb = gen.db;
  }

  return { db: nextDb, tenant: newTenant };
}

/**
 * Rule 19: Opening arrears from a paper notebook ("খাতার পুরনো বকেয়া").
 */
export function addOpeningArrearsCharge(
  db: NibashDatabase,
  input: {
    tenantId: string;
    unitId: string;
    propertyId: string;
    leaseId?: string;
    amountPaisa: number;
    issueDate: string;
    label?: string;
  },
): NibashDatabase {
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('অবৈধ টাকার পরিমাণ');
  }
  const charge: Charge = {
    id: makeId('chg'),
    ownerId: db.owner.id,
    propertyId: input.propertyId,
    unitId: input.unitId,
    tenantId: input.tenantId,
    leaseId: input.leaseId,
    chargeType: 'opening_arrears',
    periodStart: input.issueDate,
    periodEnd: input.issueDate,
    issueDate: input.issueDate,
    dueDate: input.issueDate,
    amountPaisa: input.amountPaisa,
    status: 'open',
    label: input.label?.trim() || 'খাতার পুরনো বকেয়া',
    createdAt: new Date().toISOString(),
  };

  return {
    ...db,
    charges: [...db.charges, charge],
    auditLog: [
      {
        id: makeId('aud'),
        ownerId: db.owner.id,
        entityType: 'charge',
        entityId: charge.id,
        action: 'created',
        timestamp: new Date().toISOString(),
        summary: 'খাতার পুরনো বকেয়া যোগ হয়েছে',
      },
      ...db.auditLog,
    ],
  };
}

/**
 * Rule 6 & 3: Record a deliberate rent/charge payment.
 * - One gesture, one idempotencyKey.
 * - Allocates to targetChargeId up to its remaining বাকি.
 * - Any leftover becomes an AdvanceCreditEntry (advance_received), NEVER rent income.
 * - Sum of allocations NEVER exceeds payment amount.
 */
export function recordChargePayment(
  db: NibashDatabase,
  input: {
    tenantId: string;
    targetChargeId: string;
    amountPaisa: number;
    paymentDate: string;
    method: PaymentMethod;
    reference?: string;
    notes?: string;
    idempotencyKey: string;
  },
): {
  db: NibashDatabase;
  payment: Payment;
  allocatedPaisa: number;
  advanceCreatedPaisa: number;
  duplicateIgnored: boolean;
} {
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('টাকার পরিমাণ সঠিক নয়');
  }

  const existing = db.payments.find((p) => p.idempotencyKey === input.idempotencyKey);
  if (existing) {
    return {
      db,
      payment: existing,
      allocatedPaisa: 0,
      advanceCreatedPaisa: 0,
      duplicateIgnored: true,
    };
  }

  const charge = db.charges.find(
    (c) => c.id === input.targetChargeId && c.tenantId === input.tenantId && c.status !== 'void',
  );
  if (!charge) {
    throw new Error('পাওনা কার্ড খুঁজে পাওয়া যায়নি');
  }

  const remaining = getChargeRemainingPaisa(db, charge.id);
  const allocatePaisa = Math.min(input.amountPaisa, remaining);
  const leftoverAdvancePaisa = input.amountPaisa - allocatePaisa;

  const nowIso = new Date().toISOString();
  const payment: Payment = {
    id: makeId('pay'),
    ownerId: db.owner.id,
    tenantId: input.tenantId,
    paymentDirection: 'inflow',
    paymentDate: input.paymentDate,
    amountPaisa: input.amountPaisa,
    method: input.method,
    reference: input.reference?.trim() || undefined,
    notes: input.notes?.trim() || '',
    status: 'posted',
    idempotencyKey: input.idempotencyKey,
    createdAt: nowIso,
  };

  const nextAllocations = [...db.paymentAllocations];
  if (allocatePaisa > 0) {
    nextAllocations.push({
      id: makeId('alc'),
      paymentId: payment.id,
      chargeId: charge.id,
      allocatedAmountPaisa: allocatePaisa,
      createdAt: nowIso,
    });
  }

  const nextAdvances = [...db.advanceEntries];
  if (leftoverAdvancePaisa > 0) {
    nextAdvances.push({
      id: makeId('adv'),
      ownerId: db.owner.id,
      tenantId: input.tenantId,
      leaseId: charge.leaseId,
      entryType: 'advance_received',
      amountPaisa: leftoverAdvancePaisa,
      effectiveDate: input.paymentDate,
      sourcePaymentId: payment.id,
      notes: 'বাকি মেটানোর পর অতিরিক্ত অগ্রিম',
      createdAt: nowIso,
    });
  }

  const draftDb: NibashDatabase = {
    ...db,
    payments: [payment, ...db.payments],
    paymentAllocations: nextAllocations,
    advanceEntries: nextAdvances,
  };

  const updatedCharges = draftDb.charges.map((c) =>
    c.id === charge.id ? { ...c, status: deriveChargeStatus(draftDb, c) } : c,
  );

  return {
    db: {
      ...draftDb,
      charges: updatedCharges,
      auditLog: [
        {
          id: makeId('aud'),
          ownerId: db.owner.id,
          entityType: 'payment',
          entityId: payment.id,
          action: 'created',
          timestamp: nowIso,
          summary: 'ভাড়া জমা হয়েছে',
        },
        ...db.auditLog,
      ],
    },
    payment,
    allocatedPaisa: allocatePaisa,
    advanceCreatedPaisa: leftoverAdvancePaisa,
    duplicateIgnored: false,
  };
}

/**
 * Apply available অগ্রিম credit to an open charge.
 */
export function applyAdvanceToCharge(
  db: NibashDatabase,
  input: {
    tenantId: string;
    chargeId: string;
    amountPaisa: number;
    effectiveDate: string;
  },
): NibashDatabase {
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('অগ্রিমের পরিমাণ সঠিক নয়');
  }
  const availableAdvance = getTenantAdvancePaisa(db, input.tenantId);
  if (input.amountPaisa > availableAdvance) {
    throw new Error('পর্যাপ্ত অগ্রিম জমা নেই');
  }
  const charge = db.charges.find((c) => c.id === input.chargeId && c.tenantId === input.tenantId);
  if (!charge || charge.status === 'void') {
    throw new Error('পাওনা কার্ড পাওয়া যায়নি');
  }
  const remaining = getChargeRemainingPaisa(db, charge.id);
  const toApply = Math.min(input.amountPaisa, remaining);
  if (toApply <= 0) return db;

  const entry: AdvanceCreditEntry = {
    id: makeId('adv'),
    ownerId: db.owner.id,
    tenantId: input.tenantId,
    leaseId: charge.leaseId,
    entryType: 'advance_applied',
    amountPaisa: toApply,
    effectiveDate: input.effectiveDate,
    relatedChargeId: charge.id,
    notes: 'অগ্রিম থেকে পাওনায় সমন্বয়',
    createdAt: new Date().toISOString(),
  };

  const draftDb: NibashDatabase = {
    ...db,
    advanceEntries: [...db.advanceEntries, entry],
  };

  return {
    ...draftDb,
    charges: draftDb.charges.map((c) =>
      c.id === charge.id ? { ...c, status: deriveChargeStatus(draftDb, c) } : c,
    ),
  };
}

/**
 * Rule 7: Security Deposit is NEVER rent income and NEVER generates a rent charge.
 */
export function recordSecurityDeposit(
  db: NibashDatabase,
  input: {
    leaseId: string;
    tenantId: string;
    amountPaisa: number;
    effectiveDate: string;
    method: PaymentMethod;
    notes?: string;
    idempotencyKey: string;
  },
): { db: NibashDatabase; duplicateIgnored: boolean } {
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('জামানতের পরিমাণ সঠিক নয়');
  }
  if (db.depositEntries.some((d) => d.idempotencyKey && d.idempotencyKey === input.idempotencyKey)) {
    return { db, duplicateIgnored: true };
  }

  const entry: SecurityDepositEntry = {
    id: makeId('dep'),
    ownerId: db.owner.id,
    leaseId: input.leaseId,
    tenantId: input.tenantId,
    entryType: 'received',
    amountPaisa: input.amountPaisa,
    effectiveDate: input.effectiveDate,
    method: input.method,
    notes: input.notes?.trim() || 'জামানত গ্রহণ',
    idempotencyKey: input.idempotencyKey,
    createdAt: new Date().toISOString(),
  };

  return {
    db: {
      ...db,
      depositEntries: [entry, ...db.depositEntries],
      auditLog: [
        {
          id: makeId('aud'),
          ownerId: db.owner.id,
          entityType: 'deposit',
          entityId: entry.id,
          action: 'created',
          timestamp: new Date().toISOString(),
          summary: 'জামানত গ্রহণ',
        },
        ...db.auditLog,
      ],
    },
    duplicateIgnored: false,
  };
}

/**
 * Rule: Reversal keeps the original posted payment row marked 'reversed'.
 * Restores বাকি on affected charges and cancels any advance_received linked to it.
 */
export function reversePayment(
  db: NibashDatabase,
  paymentId: string,
  reversalDateIso: string,
): NibashDatabase {
  const payment = db.payments.find((p) => p.id === paymentId);
  if (!payment || payment.status === 'reversed') {
    return db;
  }

  const nowIso = new Date().toISOString();
  const updatedPayments = db.payments.map((p) =>
    p.id === paymentId ? { ...p, status: 'reversed' as const, reversedAt: nowIso } : p,
  );

  // Reverse any advance_received created by this payment
  const linkedAdvances = db.advanceEntries.filter(
    (ae) => ae.sourcePaymentId === paymentId && ae.entryType === 'advance_received',
  );
  const reversalAdvanceEntries: AdvanceCreditEntry[] = linkedAdvances.map((ae) => ({
    id: makeId('adv'),
    ownerId: db.owner.id,
    tenantId: ae.tenantId,
    leaseId: ae.leaseId,
    entryType: 'reversal',
    amountPaisa: ae.amountPaisa,
    effectiveDate: reversalDateIso,
    sourcePaymentId: paymentId,
    notes: 'জমা ফেরত দেওয়ায় অগ্রিম বাতিল',
    createdAt: nowIso,
  }));

  const affectedChargeIds = new Set(
    db.paymentAllocations.filter((al) => al.paymentId === paymentId).map((al) => al.chargeId),
  );

  const draftDb: NibashDatabase = {
    ...db,
    payments: updatedPayments,
    advanceEntries: [...db.advanceEntries, ...reversalAdvanceEntries],
  };

  const updatedCharges = draftDb.charges.map((c) =>
    affectedChargeIds.has(c.id) ? { ...c, status: deriveChargeStatus(draftDb, c) } : c,
  );

  return {
    ...draftDb,
    charges: updatedCharges,
    auditLog: [
      {
        id: makeId('aud'),
        ownerId: db.owner.id,
        entityType: 'payment',
        entityId: paymentId,
        action: 'reversed',
        timestamp: nowIso,
        summary: 'জমা ফেরত / বাতিল চিহ্নিত',
      },
      ...db.auditLog,
    ],
  };
}

export function getTenantAdvancePaisa(db: NibashDatabase, tenantId: string): number {
  let total = 0;
  for (const ae of db.advanceEntries) {
    if (ae.tenantId !== tenantId) continue;
    if (ae.entryType === 'advance_received') total += ae.amountPaisa;
    else if (
      ae.entryType === 'advance_applied' ||
      ae.entryType === 'refund' ||
      ae.entryType === 'reversal'
    ) {
      total -= ae.amountPaisa;
    }
  }
  return Math.max(0, total);
}

export function getTenantDepositPaisa(db: NibashDatabase, tenantId: string): number {
  let total = 0;
  for (const dep of db.depositEntries) {
    if (dep.tenantId !== tenantId) continue;
    if (dep.entryType === 'received') total += dep.amountPaisa;
    else if (
      dep.entryType === 'refund' ||
      dep.entryType === 'deduction' ||
      dep.entryType === 'reversal'
    ) {
      total -= dep.amountPaisa;
    }
  }
  return Math.max(0, total);
}

export function getTenantBakiPaisa(db: NibashDatabase, tenantId: string): number {
  return db.charges
    .filter((c) => c.tenantId === tenantId && c.status !== 'void')
    .reduce((sum, c) => sum + getChargeRemainingPaisa(db, c.id), 0);
}

export function getLoanRemainingPaisa(db: NibashDatabase, loanId: string): number {
  const loan = db.loans.find((l) => l.id === loanId);
  if (!loan) return 0;
  const repaid = db.loanRepayments
    .filter((r) => r.loanId === loanId && r.status === 'posted')
    .reduce((sum, r) => sum + r.amountPaisa, 0);
  return Math.max(0, loan.principalPaisa - repaid);
}

/**
 * Rule 8: Loan repayment reduces personal loan remaining principal ONLY.
 * Never affects rent পাওনা, জমা, বাকি, or property খরচ.
 */
export function recordLoanRepayment(
  db: NibashDatabase,
  input: {
    loanId: string;
    amountPaisa: number;
    repaymentDate: string;
    method: PaymentMethod;
    notes?: string;
    idempotencyKey: string;
  },
): { db: NibashDatabase; duplicateIgnored: boolean } {
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('টাকার পরিমাণ সঠিক নয়');
  }
  if (db.loanRepayments.some((r) => r.idempotencyKey === input.idempotencyKey)) {
    return { db, duplicateIgnored: true };
  }
  const loan = db.loans.find((l) => l.id === input.loanId);
  if (!loan) throw new Error('লোন কার্ড পাওয়া যায়নি');

  const remaining = getLoanRemainingPaisa(db, loan.id);
  const applied = Math.min(input.amountPaisa, remaining);
  if (applied <= 0) {
    throw new Error('এই লোন ইতিমধ্যে সম্পূর্ণ পরিশোধ হয়েছে');
  }

  const repayment: LoanRepayment = {
    id: makeId('lrp'),
    ownerId: db.owner.id,
    loanId: loan.id,
    amountPaisa: applied,
    repaymentDate: input.repaymentDate,
    method: input.method,
    notes: input.notes?.trim() || 'লোন ফেরত',
    status: 'posted',
    idempotencyKey: input.idempotencyKey,
    createdAt: new Date().toISOString(),
  };

  const draftDb: NibashDatabase = {
    ...db,
    loanRepayments: [repayment, ...db.loanRepayments],
  };

  const newRem = getLoanRemainingPaisa(draftDb, loan.id);
  const updatedLoans: PersonalLoan[] = draftDb.loans.map((l) =>
    l.id === loan.id ? { ...l, status: newRem === 0 ? 'settled' : 'open' } : l,
  );

  return {
    db: {
      ...draftDb,
      loans: updatedLoans,
    },
    duplicateIgnored: false,
  };
}

export function recordPropertyExpense(
  db: NibashDatabase,
  input: {
    propertyId?: string;
    category: string;
    payee: string;
    expenseDate: string;
    amountPaisa: number;
    method: PaymentMethod;
    notes?: string;
  },
): NibashDatabase {
  if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
    throw new Error('খরচের পরিমাণ সঠিক নয়');
  }
  const expense: Expense = {
    id: makeId('exp'),
    ownerId: db.owner.id,
    propertyId: input.propertyId,
    category: input.category,
    payee: input.payee.trim(),
    expenseDate: input.expenseDate,
    amountPaisa: input.amountPaisa,
    method: input.method,
    notes: input.notes?.trim() || '',
    status: 'posted',
    createdAt: new Date().toISOString(),
  };

  return {
    ...db,
    expenses: [expense, ...db.expenses],
  };
}

export interface HomeCardTotals {
  pawnaPaisa: number;
  jomaPaisa: number;
  bakiPaisa: number;
  khorochPaisa: number;
}

/**
 * Rule 4, 7, 8: Home shows 4 strictly separate numbers: পাওনা, জমা, বাকি, খরচ.
 * - Deposit (জামানত) is NEVER in পাওনা or জমা.
 * - Unapplied Advance (অগ্রিম) is NEVER in rent জমা income.
 * - Loan repayments are NEVER in rent জমা or পাওনা.
 */
export function computeHomeTotals(db: NibashDatabase): HomeCardTotals {
  const activeCharges = db.charges.filter((c) => c.status !== 'void');
  const adjustmentsByCharge = new Map<string, number>();
  for (const adj of db.adjustments) {
    adjustmentsByCharge.set(
      adj.chargeId,
      (adjustmentsByCharge.get(adj.chargeId) ?? 0) + adj.amountPaisa,
    );
  }

  const pawnaPaisa = activeCharges.reduce(
    (sum, c) => sum + c.amountPaisa + (adjustmentsByCharge.get(c.id) ?? 0),
    0,
  );

  const postedPaymentIds = new Set(
    db.payments.filter((p) => p.status === 'posted').map((p) => p.id),
  );
  const activeChargeIds = new Set(activeCharges.map((c) => c.id));

  const cashAllocatedPaisa = db.paymentAllocations
    .filter((al) => postedPaymentIds.has(al.paymentId) && activeChargeIds.has(al.chargeId))
    .reduce((sum, al) => sum + al.allocatedAmountPaisa, 0);

  const advanceAppliedPaisa = db.advanceEntries
    .filter((ae) => ae.entryType === 'advance_applied' && ae.relatedChargeId && activeChargeIds.has(ae.relatedChargeId))
    .reduce((sum, ae) => sum + ae.amountPaisa, 0);

  const jomaPaisa = cashAllocatedPaisa + advanceAppliedPaisa;

  const bakiPaisa = activeCharges.reduce(
    (sum, c) => sum + getChargeRemainingPaisa(db, c.id),
    0,
  );

  const khorochPaisa = db.expenses
    .filter((e) => e.status === 'posted')
    .reduce((sum, e) => sum + e.amountPaisa, 0);

  return {
    pawnaPaisa,
    jomaPaisa,
    bakiPaisa,
    khorochPaisa,
  };
}

/**
 * Current-month Home Summary ("এই মাসের সামারি"):
 * Computes পাওনা, জমা, বাকি for charges belonging to `yearMonth` (`YYYY-MM`),
 * and খরচ for expenses dated in `yearMonth`.
 */
export function computeHomeTotalsForMonth(
  db: NibashDatabase,
  yearMonth: string,
): HomeCardTotals {
  const activeMonthCharges = db.charges.filter(
    (c) =>
      c.status !== 'void' &&
      (c.periodStart.startsWith(yearMonth) ||
        (c.chargeType === 'opening_arrears' && c.issueDate.startsWith(yearMonth))),
  );

  const adjustmentsByCharge = new Map<string, number>();
  for (const adj of db.adjustments) {
    adjustmentsByCharge.set(
      adj.chargeId,
      (adjustmentsByCharge.get(adj.chargeId) ?? 0) + adj.amountPaisa,
    );
  }

  const pawnaPaisa = activeMonthCharges.reduce(
    (sum, c) => sum + c.amountPaisa + (adjustmentsByCharge.get(c.id) ?? 0),
    0,
  );

  const postedPaymentIds = new Set(
    db.payments.filter((p) => p.status === 'posted').map((p) => p.id),
  );
  const monthChargeIds = new Set(activeMonthCharges.map((c) => c.id));

  const cashAllocatedPaisa = db.paymentAllocations
    .filter((al) => postedPaymentIds.has(al.paymentId) && monthChargeIds.has(al.chargeId))
    .reduce((sum, al) => sum + al.allocatedAmountPaisa, 0);

  const advanceAppliedPaisa = db.advanceEntries
    .filter(
      (ae) =>
        ae.entryType === 'advance_applied' &&
        ae.relatedChargeId &&
        monthChargeIds.has(ae.relatedChargeId),
    )
    .reduce((sum, ae) => sum + ae.amountPaisa, 0);

  const jomaPaisa = cashAllocatedPaisa + advanceAppliedPaisa;

  const bakiPaisa = activeMonthCharges.reduce(
    (sum, c) => sum + getChargeRemainingPaisa(db, c.id),
    0,
  );

  const khorochPaisa = db.expenses
    .filter((e) => e.status === 'posted' && e.expenseDate.startsWith(yearMonth))
    .reduce((sum, e) => sum + e.amountPaisa, 0);

  return {
    pawnaPaisa,
    jomaPaisa,
    bakiPaisa,
    khorochPaisa,
  };
}

/**
 * Wipe all demo/ledger entities so the landlord can start from a completely blank ledger
 * while preserving owner preferences (language, PIN lock, logo, reducedMotion).
 */
export function clearAllLedgerData(db: NibashDatabase): NibashDatabase {
  return {
    ...db,
    properties: [],
    units: [],
    tenants: [],
    leases: [],
    rentRevisions: [],
    charges: [],
    adjustments: [],
    payments: [],
    paymentAllocations: [],
    advanceEntries: [],
    depositEntries: [],
    expenses: [],
    loans: [],
    loanRepayments: [],
    documents: [],
    auditLog: [
      {
        id: makeId('aud'),
        ownerId: db.owner.id,
        entityType: 'owner',
        entityId: db.owner.id,
        action: 'cleared_all',
        timestamp: new Date().toISOString(),
        summary: 'হিসাবখাতার সব তথ্য মুছে নতুন খালি খাতা শুরু হয়েছে',
      },
    ],
  };
}

export function deletePropertyCascade(db: NibashDatabase, propertyId: string): NibashDatabase {
  const removedUnitIds = new Set(
    db.units.filter((u) => u.propertyId === propertyId).map((u) => u.id),
  );
  const removedLeaseIds = new Set(
    db.leases.filter((l) => removedUnitIds.has(l.unitId)).map((l) => l.id),
  );
  const removedChargeIds = new Set(
    db.charges
      .filter((c) => c.propertyId === propertyId || removedUnitIds.has(c.unitId))
      .map((c) => c.id),
  );

  return {
    ...db,
    properties: db.properties.filter((p) => p.id !== propertyId),
    units: db.units.filter((u) => u.propertyId !== propertyId),
    leases: db.leases.filter((l) => !removedLeaseIds.has(l.id)),
    rentRevisions: db.rentRevisions.filter((r) => !removedLeaseIds.has(r.leaseId)),
    charges: db.charges.filter((c) => !removedChargeIds.has(c.id)),
    adjustments: db.adjustments.filter((a) => !removedChargeIds.has(a.chargeId)),
    paymentAllocations: db.paymentAllocations.filter((al) => !removedChargeIds.has(al.chargeId)),
    advanceEntries: db.advanceEntries.filter(
      (ae) =>
        (!ae.leaseId || !removedLeaseIds.has(ae.leaseId)) &&
        (!ae.relatedChargeId || !removedChargeIds.has(ae.relatedChargeId)),
    ),
    depositEntries: db.depositEntries.filter((dep) => !removedLeaseIds.has(dep.leaseId)),
    expenses: db.expenses.filter((exp) => exp.propertyId !== propertyId),
    auditLog: [
      {
        id: makeId('aud'),
        ownerId: db.owner.id,
        entityType: 'property',
        entityId: propertyId,
        action: 'deleted',
        timestamp: new Date().toISOString(),
        summary: 'বাড়ি ও এর ইউনিট/ভাড়া হিসাব মুছে ফেলা হয়েছে',
      },
      ...db.auditLog,
    ],
  };
}

export function deleteUnitCascade(db: NibashDatabase, unitId: string): NibashDatabase {
  const removedLeaseIds = new Set(
    db.leases.filter((l) => l.unitId === unitId).map((l) => l.id),
  );
  const removedChargeIds = new Set(
    db.charges.filter((c) => c.unitId === unitId).map((c) => c.id),
  );

  return {
    ...db,
    units: db.units.filter((u) => u.id !== unitId),
    leases: db.leases.filter((l) => !removedLeaseIds.has(l.id)),
    rentRevisions: db.rentRevisions.filter((r) => !removedLeaseIds.has(r.leaseId)),
    charges: db.charges.filter((c) => !removedChargeIds.has(c.id)),
    adjustments: db.adjustments.filter((a) => !removedChargeIds.has(a.chargeId)),
    paymentAllocations: db.paymentAllocations.filter((al) => !removedChargeIds.has(al.chargeId)),
    advanceEntries: db.advanceEntries.filter(
      (ae) =>
        (!ae.leaseId || !removedLeaseIds.has(ae.leaseId)) &&
        (!ae.relatedChargeId || !removedChargeIds.has(ae.relatedChargeId)),
    ),
    depositEntries: db.depositEntries.filter((dep) => !removedLeaseIds.has(dep.leaseId)),
  };
}

export function deleteTenantCascade(db: NibashDatabase, tenantId: string): NibashDatabase {
  const tenantLeaseIds = new Set(
    db.leases.filter((l) => l.tenantId === tenantId).map((l) => l.id),
  );
  const freedUnitIds = new Set(
    db.leases.filter((l) => l.tenantId === tenantId && l.status === 'active').map((l) => l.unitId),
  );
  const tenantChargeIds = new Set(
    db.charges.filter((c) => c.tenantId === tenantId).map((c) => c.id),
  );
  const tenantPaymentIds = new Set(
    db.payments.filter((p) => p.tenantId === tenantId).map((p) => p.id),
  );

  return {
    ...db,
    tenants: db.tenants.filter((t) => t.id !== tenantId),
    units: db.units.map((u) =>
      freedUnitIds.has(u.id) ? { ...u, status: 'vacant' as const, updatedAt: new Date().toISOString() } : u,
    ),
    leases: db.leases.filter((l) => l.tenantId !== tenantId),
    rentRevisions: db.rentRevisions.filter((r) => !tenantLeaseIds.has(r.leaseId)),
    charges: db.charges.filter((c) => c.tenantId !== tenantId),
    adjustments: db.adjustments.filter((a) => !tenantChargeIds.has(a.chargeId)),
    payments: db.payments.filter((p) => p.tenantId !== tenantId),
    paymentAllocations: db.paymentAllocations.filter(
      (al) => !tenantPaymentIds.has(al.paymentId) && !tenantChargeIds.has(al.chargeId),
    ),
    advanceEntries: db.advanceEntries.filter((ae) => ae.tenantId !== tenantId),
    depositEntries: db.depositEntries.filter((dep) => dep.tenantId !== tenantId),
    documents: db.documents.filter((d) => d.entityId !== tenantId),
    auditLog: [
      {
        id: makeId('aud'),
        ownerId: db.owner.id,
        entityType: 'tenant',
        entityId: tenantId,
        action: 'deleted',
        timestamp: new Date().toISOString(),
        summary: 'মানুষ / ভাড়াটিয়ার কার্ড ও হিসাব মুছে ফেলা হয়েছে',
      },
      ...db.auditLog,
    ],
  };
}

export function deleteChargeCascade(db: NibashDatabase, chargeId: string): NibashDatabase {
  return {
    ...db,
    charges: db.charges.filter((c) => c.id !== chargeId),
    adjustments: db.adjustments.filter((a) => a.chargeId !== chargeId),
    paymentAllocations: db.paymentAllocations.filter((al) => al.chargeId !== chargeId),
    advanceEntries: db.advanceEntries.filter((ae) => ae.relatedChargeId !== chargeId),
  };
}

export function deleteExpense(db: NibashDatabase, expenseId: string): NibashDatabase {
  return {
    ...db,
    expenses: db.expenses.filter((e) => e.id !== expenseId),
  };
}

export function deleteLoanCascade(db: NibashDatabase, loanId: string): NibashDatabase {
  return {
    ...db,
    loans: db.loans.filter((l) => l.id !== loanId),
    loanRepayments: db.loanRepayments.filter((r) => r.loanId !== loanId),
  };
}

export function getTenantsWithBaki(db: NibashDatabase): Array<{
  tenant: Tenant;
  unit?: Unit;
  property?: Property;
  bakiPaisa: number;
}> {
  const result: Array<{
    tenant: Tenant;
    unit?: Unit;
    property?: Property;
    bakiPaisa: number;
  }> = [];

  for (const tenant of db.tenants) {
    const bakiPaisa = getTenantBakiPaisa(db, tenant.id);
    if (bakiPaisa <= 0) continue;
    const lease = db.leases.find((l) => l.tenantId === tenant.id && l.status === 'active')
      ?? db.leases.find((l) => l.tenantId === tenant.id);
    const unit = lease ? db.units.find((u) => u.id === lease.unitId) : undefined;
    const property = unit ? db.properties.find((p) => p.id === unit.propertyId) : undefined;
    result.push({ tenant, unit, property, bakiPaisa });
  }

  return result.sort((a, b) => b.bakiPaisa - a.bakiPaisa);
}

/**
 * Pure geometry check for deliberate card drops (Rule 3: collision never commits;
 * only release clearly inside a pre-drawn zone commits).
 */
export interface RectBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function isDropClearlyInsideZone(
  pointerX: number,
  pointerY: number,
  zone: RectBox | null,
  velocityMagnitude: number,
  maxAllowedReleaseSpeed = 900,
): boolean {
  if (!zone) return false;
  if (velocityMagnitude > maxAllowedReleaseSpeed) return false;
  return (
    pointerX >= zone.left &&
    pointerX <= zone.right &&
    pointerY >= zone.top &&
    pointerY <= zone.bottom
  );
}
