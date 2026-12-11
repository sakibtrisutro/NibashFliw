import { recordPropertyExpense } from './accounting';
import type { NibashDatabase } from './types';

type DB = NibashDatabase & Record<string, any>;
type Target = { unitId: string; tenantId?: string; manualAmountPaisa?: number };
export type UtilitySplitTargetInput = Target;

const id = (prefix: string) =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;

function methodName(value: string): 'equal' | 'submeter' | 'occupants' | 'fixed' {
  if (value === 'metered' || value === 'submeter') return 'submeter';
  if (value === 'fixed_per_unit' || value === 'fixed') return 'fixed';
  return 'equal';
}

export function getUtilityLabelBn(type: string, customLabel?: string): string {
  const labels: Record<string, string> = {
    electricity: 'বিদ্যুৎ', gas: 'গ্যাস', water: 'পানি',
    internet: 'ইন্টারনেট', service: 'সার্ভিস চার্জ',
    service_charge: 'সার্ভিস চার্জ', custom: customLabel || 'অন্যান্য',
    other: customLabel || 'অন্যান্য',
  };
  return labels[type] || customLabel || 'অন্যান্য';
}

export function calculateUtilityAllocationsPreview(input: {
  allocationMethod: string;
  totalAmountPaisa: number;
  fixedPerUnitPaisa?: number;
  targets: Target[];
}): Array<Target & { allocatedAmountPaisa: number }> {
  const { totalAmountPaisa, targets } = input;
  if (!Number.isSafeInteger(totalAmountPaisa) || totalAmountPaisa <= 0) {
    throw new Error('মোট বিলের পরিমাণ সঠিক নয়');
  }
  if (!targets.length) throw new Error('অন্তত একটি ইউনিট নির্বাচন করুন');
  const method = input.allocationMethod;
  let weights = targets.map(() => 1);
  if (method === 'manual') {
    const sum = targets.reduce((n, t) => n + Math.max(0, Math.floor(t.manualAmountPaisa || 0)), 0);
    if (sum !== totalAmountPaisa) throw new Error('ম্যানুয়াল ভাগের মোট টাকা বিলের সমান হতে হবে');
    return targets.map(t => ({ ...t, allocatedAmountPaisa: Math.max(0, Math.floor(t.manualAmountPaisa || 0)) }));
  }
  if (method === 'fixed_per_unit') {
    const each = Math.floor(input.fixedPerUnitPaisa || 0);
    if (each <= 0) throw new Error('ইউনিট প্রতি নির্দিষ্ট টাকা লিখুন');
    const amounts = targets.map(() => each);
    amounts[amounts.length - 1] += totalAmountPaisa - amounts.reduce((a,b)=>a+b,0);
    if (amounts.some(n => n < 0)) throw new Error('নির্দিষ্ট টাকা মোট বিলের চেয়ে বেশি');
    return targets.map((t,i)=>({...t, allocatedAmountPaisa: amounts[i]}));
  }
  if (method === 'metered') {
    // Meter readings/rates are used to calculate the bill total in the UI.
    // Without per-target readings, split by equal shares rather than inventing readings.
    weights = targets.map(() => 1);
  }
  const totalWeight = weights.reduce((a,b)=>a+b,0);
  let assigned = 0;
  return targets.map((t,i) => {
    const amount = i === targets.length - 1
      ? totalAmountPaisa - assigned
      : Math.floor(totalAmountPaisa * weights[i] / totalWeight);
    assigned += amount;
    return { ...t, allocatedAmountPaisa: amount };
  });
}

export function createUtilityMeter(dbInput: NibashDatabase, input: any): { db: NibashDatabase; meter: any } {
  const db = dbInput as DB;
  if (!db.properties.some(p => p.id === input.propertyId)) throw new Error('বাড়ি পাওয়া যায়নি');
  if (input.unitId && !db.units.some(u => u.id === input.unitId)) throw new Error('ইউনিট পাওয়া যায়নি');
  const meter = {
    id: id('meter'), propertyId: input.propertyId, unitId: input.unitId,
    utilityType: input.utilityType, meterIdentifier: String(input.meterIdentifier || '').trim(),
    unitOfMeasure: input.unitOfMeasure || '', allocationMethod: input.allocationMethod || 'equal_split',
    ratePaisaPerUnit: Math.max(0, Math.floor(input.ratePaisaPerUnit || 0)),
    active: true, createdAt: new Date().toISOString(),
  };
  return { db: { ...db, utilityMeters: [meter, ...(db.utilityMeters || [])] } as NibashDatabase, meter };
}

export function toggleUtilityMeter(dbInput: NibashDatabase, meterId: string): NibashDatabase {
  const db = dbInput as DB;
  return { ...db, utilityMeters: (db.utilityMeters || []).map((m:any) =>
    m.id === meterId ? { ...m, active: m.active === false } : m) } as NibashDatabase;
}

export function createUtilityBillAndAllocations(dbInput: NibashDatabase, input: any): {
  db: NibashDatabase; bill: any; createdChargesCount: number;
} {
  const db = dbInput as DB;
  if (!Number.isSafeInteger(input.totalAmountPaisa) || input.totalAmountPaisa <= 0) throw new Error('বিলের টাকা সঠিক নয়');
  const property = db.properties.find((p:any) => p.id === input.propertyId);
  if (!property) throw new Error('বাড়ি পাওয়া যায়নি');
  const allocations = calculateUtilityAllocationsPreview({
    allocationMethod: input.allocationMethod,
    totalAmountPaisa: input.totalAmountPaisa,
    fixedPerUnitPaisa: input.fixedPerUnitPaisa,
    targets: input.targets || [],
  });
  const billId = id('ubill');
  const now = new Date().toISOString();
  const bill = {
    id: billId, ownerId: db.owner.id, propertyId: input.propertyId,
    meterId: input.meterId, utilityType: input.utilityType,
    customLabel: input.customLabel, periodStart: input.periodStart, periodEnd: input.periodEnd,
    previousReading: input.previousReading, currentReading: input.currentReading,
    totalAmountPaisa: input.totalAmountPaisa, dueDate: input.dueDate,
    paidByOwner: !!input.paidByOwner, paymentMethod: input.paymentMethod,
    allocationMethod: input.allocationMethod, status: 'allocated',
    notes: input.notes || '', createdAt: now,
  };
  let next = { ...db, utilityBills: [bill, ...(db.utilityBills || [])],
    utilityAllocations: [...(db.utilityAllocations || []), ...allocations.map(a => ({
      id: id('ual'), billId, utilityBillId: billId, unitId: a.unitId,
      tenantId: a.tenantId, allocatedAmountPaisa: a.allocatedAmountPaisa, createdAt: now,
    }))] } as DB;

  let createdChargesCount = 0;
  if (!input.paidByOwner) {
    for (const a of allocations) {
      if (a.allocatedAmountPaisa <= 0 || !a.tenantId) continue;
      const unit = next.units.find((u:any) => u.id === a.unitId);
      const lease = next.leases.find((l:any) => l.unitId === a.unitId && l.tenantId === a.tenantId && l.status === 'active');
      if (!unit || !lease) continue;
      const charge = {
        id: id('chg'), ownerId: next.owner.id, propertyId: input.propertyId,
        unitId: a.unitId, tenantId: a.tenantId, leaseId: lease.id, sourceId: billId,
        chargeType: 'utility', periodStart: input.periodStart, periodEnd: input.periodEnd,
        issueDate: input.periodEnd, dueDate: input.dueDate || input.periodEnd,
        amountPaisa: a.allocatedAmountPaisa, status: 'open',
        label: getUtilityLabelBn(input.utilityType, input.customLabel), createdAt: now,
      };
      next.charges = [charge, ...next.charges];
      const allocation = next.utilityAllocations.find((x:any)=>x.billId===billId && x.unitId===a.unitId);
      if (allocation) allocation.chargeId = charge.id;
      createdChargesCount++;
    }
  }
  if (input.paidByOwner) {
    next = recordPropertyExpense(next as NibashDatabase, {
      propertyId: input.propertyId, category: 'utility',
      payee: getUtilityLabelBn(input.utilityType, input.customLabel),
      expenseDate: input.periodEnd, amountPaisa: input.totalAmountPaisa,
      method: input.paymentMethod || 'cash', notes: input.notes || 'Utility bill paid by owner',
    }) as DB;
  }
  return { db: next as NibashDatabase, bill, createdChargesCount };
}

export function voidUtilityBill(dbInput: NibashDatabase, billId: string): NibashDatabase {
  const db = dbInput as DB;
  const bill = (db.utilityBills || []).find((b:any) => b.id === billId);
  if (!bill) throw new Error('বিল পাওয়া যায়নি');
  const allocations = (db.utilityAllocations || []).filter((a:any) => a.billId === billId);
  const chargeIds = new Set(allocations.map((a:any) => a.chargeId).filter(Boolean));
  for (const chargeId of chargeIds) {
    const charge = db.charges.find((c:any) => c.id === chargeId);
    if (charge && charge.status !== 'void') {
      const paid = db.paymentAllocations.some((a:any) => a.chargeId === chargeId &&
        db.payments.some((p:any) => p.id === a.paymentId && p.status === 'posted'));
      const advance = db.advanceEntries.some((a:any) => a.relatedChargeId === chargeId && a.entryType === 'advance_applied');
      if (paid || advance) throw new Error('এই বিলের কোনো পাওনা পরিশোধ/সমন্বয় হয়েছে; আগে সংশ্লিষ্ট হিসাব ঠিক করুন');
    }
  }
  return {
    ...db,
    utilityBills: (db.utilityBills || []).map((b:any) => b.id === billId ? { ...b, status: 'void' } : b),
    charges: db.charges.map((c:any) => chargeIds.has(c.id) ? { ...c, status: 'void' } : c),
  } as NibashDatabase;
        }
