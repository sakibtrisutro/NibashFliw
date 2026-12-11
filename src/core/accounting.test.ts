import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedDatabase } from './seed';
import {
  addOpeningArrearsCharge,
  computeHomeTotals,
  generateMonthlyRentCharges,
  getChargeRemainingPaisa,
  getEffectiveMonthlyRentPaisa,
  getLoanRemainingPaisa,
  getTenantAdvancePaisa,
  getTenantBakiPaisa,
  getTenantDepositPaisa,
  isDropClearlyInsideZone,
  recordChargePayment,
  recordLoanRepayment,
  recordSecurityDeposit,
  reversePayment,
} from './accounting';
import { formatDateBn, formatDueDay, formatTaka } from './format';

test('1. Generate rent twice for same month creates no duplicate charges', () => {
  const db = createSeedDatabase();
  const first = generateMonthlyRentCharges(db, '2027-01', '2027-01-01');
  assert.equal(first.createdCount, 5);

  const second = generateMonthlyRentCharges(first.db, '2027-01', '2027-01-01');
  assert.equal(second.createdCount, 0);
  assert.equal(second.db.charges.length, first.db.charges.length);
});

test('2. Partial payment then second payment clears বাকি cleanly', () => {
  let db = createSeedDatabase();
  // chg_3 is ৳19,000 (1900000 paisa) for ten_3, currently open
  assert.equal(getChargeRemainingPaisa(db, 'chg_3'), 1900000);

  const p1 = recordChargePayment(db, {
    tenantId: 'ten_3',
    targetChargeId: 'chg_3',
    amountPaisa: 1000000,
    paymentDate: '2026-12-07',
    method: 'cash',
    idempotencyKey: 'k_part_1',
  });
  db = p1.db;
  assert.equal(getChargeRemainingPaisa(db, 'chg_3'), 900000);
  assert.equal(db.charges.find((c) => c.id === 'chg_3')?.status, 'partially_paid');

  const p2 = recordChargePayment(db, {
    tenantId: 'ten_3',
    targetChargeId: 'chg_3',
    amountPaisa: 900000,
    paymentDate: '2026-12-10',
    method: 'bKash',
    idempotencyKey: 'k_part_2',
  });
  db = p2.db;
  assert.equal(getChargeRemainingPaisa(db, 'chg_3'), 0);
  assert.equal(db.charges.find((c) => c.id === 'chg_3')?.status, 'paid');
});

test('3. Overpayment creates অগ্রিম entry, NOT extra rent income', () => {
  const db0 = createSeedDatabase();
  const homeBefore = computeHomeTotals(db0);
  // chg_4 is ৳22,000 (2200000 paisa) for ten_4
  const res = recordChargePayment(db0, {
    tenantId: 'ten_4',
    targetChargeId: 'chg_4',
    amountPaisa: 2500000, // ৳25,000 -> ৳3,000 leftover অগ্রিম
    paymentDate: '2026-12-10',
    method: 'cash',
    idempotencyKey: 'k_over_1',
  });

  assert.equal(res.allocatedPaisa, 2200000);
  assert.equal(res.advanceCreatedPaisa, 300000);
  assert.equal(getTenantAdvancePaisa(res.db, 'ten_4'), 300000);

  const homeAfter = computeHomeTotals(res.db);
  // Rent জমা increases by 22,00,000 (not 25,00,000!)
  assert.equal(homeAfter.jomaPaisa - homeBefore.jomaPaisa, 2200000);
});

test('4. Security deposit (জামানত) never appears in rent পাওনা, জমা, or বাকি', () => {
  const db0 = createSeedDatabase();
  const homeBefore = computeHomeTotals(db0);
  const depBefore = getTenantDepositPaisa(db0, 'ten_3');

  const res = recordSecurityDeposit(db0, {
    leaseId: 'lease_3',
    tenantId: 'ten_3',
    amountPaisa: 1500000,
    effectiveDate: '2026-12-11',
    method: 'bank',
    idempotencyKey: 'k_dep_1',
  });

  const homeAfter = computeHomeTotals(res.db);
  assert.deepEqual(homeAfter, homeBefore);
  assert.equal(getTenantDepositPaisa(res.db, 'ten_3'), depBefore + 1500000);
});

test('5. Loan repayment reduces personal loan principal without changing rent totals', () => {
  const db0 = createSeedDatabase();
  const homeBefore = computeHomeTotals(db0);
  const remBefore = getLoanRemainingPaisa(db0, 'loan_1');
  assert.equal(remBefore, 2000000);

  const res = recordLoanRepayment(db0, {
    loanId: 'loan_1',
    amountPaisa: 500000,
    repaymentDate: '2026-12-11',
    method: 'cash',
    idempotencyKey: 'k_loan_1',
  });

  assert.equal(getLoanRemainingPaisa(res.db, 'loan_1'), 1500000);
  assert.deepEqual(computeHomeTotals(res.db), homeBefore);
});

test('6. Reversal restores বাকি and keeps original payment row marked reversed', () => {
  const db0 = createSeedDatabase();
  // chg_1 originally 18,00,000, pay_1 allocated 10,00,000 -> remaining 8,00,000
  assert.equal(getChargeRemainingPaisa(db0, 'chg_1'), 800000);

  const dbRev = reversePayment(db0, 'pay_1', '2026-12-11');
  const revRow = dbRev.payments.find((p) => p.id === 'pay_1');
  assert.equal(revRow?.status, 'reversed');
  assert.equal(getChargeRemainingPaisa(dbRev, 'chg_1'), 1800000);
  assert.equal(dbRev.charges.find((c) => c.id === 'chg_1')?.status, 'open');
});

test('7. Opening arrears charge (খাতার পুরনো বকেয়া) can be created and paid', () => {
  let db = createSeedDatabase();
  const bakiBefore = getTenantBakiPaisa(db, 'ten_5');
  assert.equal(bakiBefore, 0);

  db = addOpeningArrearsCharge(db, {
    tenantId: 'ten_5',
    unitId: 'unit_6',
    propertyId: 'prop_2',
    leaseId: 'lease_5',
    amountPaisa: 450000,
    issueDate: '2026-12-11',
  });

  const opening = db.charges.find(
    (c) => c.tenantId === 'ten_5' && c.chargeType === 'opening_arrears',
  );
  assert.ok(opening);
  assert.equal(opening.label, 'খাতার পুরনো বকেয়া');
  assert.equal(getTenantBakiPaisa(db, 'ten_5'), 450000);

  const payRes = recordChargePayment(db, {
    tenantId: 'ten_5',
    targetChargeId: opening.id,
    amountPaisa: 450000,
    paymentDate: '2026-12-11',
    method: 'cash',
    idempotencyKey: 'k_open_pay',
  });
  assert.equal(getTenantBakiPaisa(payRes.db, 'ten_5'), 0);
});

test('8. Allocations never exceed payment amount and duplicate idempotencyKey is ignored', () => {
  const db0 = createSeedDatabase();
  const res1 = recordChargePayment(db0, {
    tenantId: 'ten_3',
    targetChargeId: 'chg_3',
    amountPaisa: 2500000,
    paymentDate: '2026-12-11',
    method: 'cash',
    idempotencyKey: 'same_gesture_key',
  });
  const totalAllocated = res1.db.paymentAllocations
    .filter((a) => a.paymentId === res1.payment.id)
    .reduce((s, a) => s + a.allocatedAmountPaisa, 0);
  assert.ok(totalAllocated <= res1.payment.amountPaisa);

  const res2 = recordChargePayment(res1.db, {
    tenantId: 'ten_3',
    targetChargeId: 'chg_3',
    amountPaisa: 2500000,
    paymentDate: '2026-12-11',
    method: 'cash',
    idempotencyKey: 'same_gesture_key',
  });
  assert.equal(res2.duplicateIgnored, true);
  assert.equal(res2.db.payments.length, res1.db.payments.length);
});

test('9. Month rent uses revision effective on or before month start (no mid-month proration)', () => {
  const db = createSeedDatabase();
  const lease = db.leases.find((l) => l.id === 'lease_1')!;
  const revisions = [
    {
      id: 'rev_1',
      leaseId: 'lease_1',
      effectiveDate: '2027-01-15',
      oldRentPaisa: 1800000,
      newRentPaisa: 2000000,
      reason: 'বার্ষিক বৃদ্ধি',
      createdAt: '2026-12-11T00:00:00Z',
    },
  ];

  // Jan 2027 starts 2027-01-01 -> revision effective 2027-01-15 does NOT prorate Jan
  assert.equal(getEffectiveMonthlyRentPaisa(lease, revisions, '2027-01-01'), 1800000);
  // Feb 2027 starts 2027-02-01 -> revision applies to whole Feb
  assert.equal(getEffectiveMonthlyRentPaisa(lease, revisions, '2027-02-01'), 2000000);
});

test('10. Missed drop outside zone or fast flick commits nothing; Western digits & dates match spec', () => {
  const zone = { left: 100, top: 200, right: 320, bottom: 340 };
  assert.equal(isDropClearlyInsideZone(50, 250, zone, 100), false);
  assert.equal(isDropClearlyInsideZone(200, 250, zone, 1200), false); // too fast (flick)
  assert.equal(isDropClearlyInsideZone(200, 250, zone, 150), true);

  assert.equal(formatTaka(1250000), '৳12,500');
  assert.equal(formatDateBn('2026-12-15', 'bn'), '15 ডিসেম্বর 2026');
  assert.equal(formatDueDay(5, 'bn'), 'প্রতি মাসের 5 তারিখ');
});
