import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFinancialAdjustment,
  addTenantPrepaidOnboarding,
  archiveProperty,
  createLease,
  createProperty,
  createUnit,
  getChargeRemainingPaisa,
  getTenantAdvancePaisa,
  getTenantDepositPaisa,
  recordChargePayment,
  recordPropertyIncome,
  recordSplitPayment,
  reverseExpense,
  reverseFinancialAdjustment,
  suggestOldestDueAllocations,
  terminateLease,
  voidCharge,
} from './accounting';
import { createMaintenanceTask, recordMaintenanceCompletionCost } from './maintenance';
import {
  generateMonthlyPayroll,
  getStaffPendingAdvancePaisa,
  recordPayrollPayment,
  recordStaffAdvance,
  reversePayrollPayment,
  addStaff,
} from './payroll';
import {
  computePersonalAccountBalancePaisa,
  computePersonalFinanceSummary,
  recordPersonalTransaction,
  transferBetweenPropertyAndPersonal,
} from './personalFinance';
import {
  buildPrivacySafeNotificationText,
  computeDueAlerts,
  isWithinQuietHours,
  setReminderStatus,
} from './reminders';
import { createEmptyDatabase, createSeedDatabase } from './seed';
import { buildCsvContent, sanitizeCsvCell } from './statementExport';
import {
  createPortableBackupArchive,
  migrateDatabaseToV2,
  restorePortableBackupArchive,
  saveEncryptedDatabase,
  unlockAndResetCorruptedVault,
  resetVaultRecoveryLockForTests,
} from './storage';
import {
  calculateUtilityAllocationsPreview,
  createUtilityBillAndAllocations,
  voidUtilityBill,
} from './utilities';
import { importEncryptedDocument, readDecryptedDocumentBytes, verifyDocumentVaultIntegrity } from './documents';

test('v1 -> v2 migration preserves all v1 entities and adds v2 tables cleanly', () => {
  const seed = createSeedDatabase();
  const legacyV1 = {
    schemaVersion: 1,
    owner: {
      id: seed.owner.id,
      displayName: 'পুরনো মালিক',
      phone: '01700000000',
      preferredLanguage: 'bn',
      currencyCode: 'BDT',
      timezone: 'Asia/Dhaka',
      defaultDueDay: 5,
      reducedMotion: false,
      createdAt: '2025-01-01T00:00:00Z',
    },
    properties: seed.properties,
    units: seed.units,
    tenants: seed.tenants,
    leases: seed.leases,
    rentRevisions: seed.rentRevisions,
    charges: seed.charges,
    payments: seed.payments,
    paymentAllocations: seed.paymentAllocations,
    advanceEntries: seed.advanceEntries,
    depositEntries: seed.depositEntries,
    adjustments: seed.adjustments,
    expenses: seed.expenses,
    loans: seed.loans,
    loanRepayments: seed.loanRepayments,
    documents: [],
    auditLog: seed.auditLog,
  };

  const { db, migratedFromV1 } = migrateDatabaseToV2(legacyV1);
  assert.equal(migratedFromV1, true);
  assert.equal(db.schemaVersion, 2);
  assert.equal(db.properties.length, seed.properties.length);
  assert.equal(db.charges.length, seed.charges.length);
  assert.equal(db.owner.onboardingCompleted, true);
  assert.ok(db.personalAccounts.length >= 1);
  assert.ok(db.personalCategories.length >= 4);
  assert.deepEqual(db.staff, []);
  assert.deepEqual(db.utilityBills, []);
});

test('Multi-charge split payment allocates accurately and leftover becomes অগ্রিম', () => {
  const db0 = createSeedDatabase();
  // ten_3 has chg_open_3 (6,50,000 paisa, due 2026-11-30) and chg_3 (19,00,000 paisa, due 2026-12-07)
  const suggested = suggestOldestDueAllocations(db0, 'ten_3', 1000000);
  assert.equal(suggested.length, 2);
  assert.equal(suggested[0].chargeId, 'chg_open_3');
  assert.equal(suggested[0].allocatedAmountPaisa, 650000);
  assert.equal(suggested[1].chargeId, 'chg_3');
  assert.equal(suggested[1].allocatedAmountPaisa, 350000);

  const paid = recordSplitPayment(db0, {
    tenantId: 'ten_3',
    amountPaisa: 2700000, // 25,50,000 total due + 1,50,000 extra advance
    paymentDate: '2026-12-12',
    method: 'bKash',
    idempotencyKey: 'split_1',
    allocations: [
      { chargeId: 'chg_open_3', allocatedAmountPaisa: 650000 },
      { chargeId: 'chg_3', allocatedAmountPaisa: 1900000 },
    ],
    retainUnallocatedAsAdvance: true,
  });

  assert.equal(getChargeRemainingPaisa(paid.db, 'chg_open_3'), 0);
  assert.equal(getChargeRemainingPaisa(paid.db, 'chg_3'), 0);
  assert.equal(getTenantAdvancePaisa(paid.db, 'ten_3'), 150000);
});

test('Financial adjustments add/reverse safely and voidCharge blocks paid charges', () => {
  let db = createSeedDatabase();
  // chg_3 is open 19,00,000. Apply -2,00,000 waiver
  db = addFinancialAdjustment(db, {
    chargeId: 'chg_3',
    amountPaisa: -200000,
    reason: 'পানির মেরামত ছাড়',
    effectiveDate: '2026-12-10',
  });
  assert.equal(getChargeRemainingPaisa(db, 'chg_3'), 1700000);

  const adjId = db.adjustments[0].id;
  db = reverseFinancialAdjustment(db, adjId);
  assert.equal(getChargeRemainingPaisa(db, 'chg_3'), 1900000);

  // chg_2 is already paid -> voidCharge must throw
  assert.throws(() => voidCharge(db, 'chg_2', 'ভুল পাওনা'), /ইতিমধ্যে টাকা জমা হয়েছে/);
  // chg_3 is unpaid -> voidCharge succeeds cleanly
  const voided = voidCharge(db, 'chg_3', 'ভুল এন্ট্রি বাতিল');
  assert.equal(voided.charges.find((c) => c.id === 'chg_3')?.status, 'void');
  assert.equal(getChargeRemainingPaisa(voided, 'chg_3'), 0);
});

test('Duplicate unitCode, overlapping active lease, and move-out settlement integrity', () => {
  let db = createEmptyDatabase();
  const propRes = createProperty(db, {
    name: 'তালুকদার মঞ্জিল',
    area: 'মিরপুর ১০',
    addressLine: 'রোড ২, ব্লক বি',
    propertyType: 'residential',
  });
  db = propRes.db;
  const u1Res = createUnit(db, {
    propertyId: propRes.property.id,
    unitCode: 'A1',
    floorLabel: '২য় তলা',
    unitType: 'flat',
  });
  db = u1Res.db;

  // Duplicate unit code blocked
  assert.throws(
    () =>
      createUnit(db, {
        propertyId: propRes.property.id,
        unitCode: 'a1',
        floorLabel: '২য় তলা',
        unitType: 'flat',
      }),
    /আগে থেকেই আছে/,
  );

  // Add two tenants and verify overlapping active lease is blocked
  const t1 = addTenantPrepaidOnboarding(db, {
    fullName: 'ভাড়াটিয়া ১',
    phone: '01711111111',
    yearMonth: '2026-12',
    todayIso: '2026-12-01',
  });
  db = t1.db;
  const t2 = addTenantPrepaidOnboarding(db, {
    fullName: 'ভাড়াটিয়া ২',
    phone: '01722222222',
    yearMonth: '2026-12',
    todayIso: '2026-12-01',
  });
  db = t2.db;

  const l1 = createLease(db, {
    unitId: u1Res.unit.id,
    tenantId: t1.tenant.id,
    startDate: '2026-12-01',
    monthlyRentPaisa: 1200000,
    rentDueDay: 5,
    securityDepositPaisa: 2000000,
  });
  db = l1.db;
  assert.equal(getTenantDepositPaisa(db, t1.tenant.id), 2000000);

  // Overlapping active lease on same unit throws
  assert.throws(
    () =>
      createLease(db, {
        unitId: u1Res.unit.id,
        tenantId: t2.tenant.id,
        startDate: '2026-12-05',
        monthlyRentPaisa: 1200000,
        rentDueDay: 5,
      }),
    /সক্রিয় চুক্তি/,
  );

  // Archiving property with active lease is blocked
  assert.throws(() => archiveProperty(db, propRes.property.id), /চলমান চুক্তি/);

  // Terminate lease with 5,000 taka deduction + 15,000 taka refund
  db = terminateLease(db, {
    leaseId: l1.lease.id,
    terminatedAt: '2026-12-20',
    reason: 'বাসা পরিবর্তন',
    depositDeductionPaisa: 500000,
    depositRefundPaisa: 1500000,
  });
  assert.equal(getTenantDepositPaisa(db, t1.tenant.id), 0);
  assert.equal(db.units.find((u) => u.id === u1Res.unit.id)?.status, 'vacant');
  assert.equal(db.tenants.find((t) => t.id === t1.tenant.id)?.status, 'former');

  // Now property archive succeeds non-destructively
  db = archiveProperty(db, propRes.property.id);
  assert.equal(db.properties.find((p) => p.id === propRes.property.id)?.status, 'archived');
});

test('Utility allocation exact poisha remainder reconciliation & included_in_rent creates zero tenant charges', () => {
  // 10001 paisa split equally across 3 units -> 3334 + 3334 + 3333 === 10001
  const preview = calculateUtilityAllocationsPreview({
    allocationMethod: 'equal_split',
    totalAmountPaisa: 10001,
    targets: [
      { unitId: 'u1', tenantId: 't1' },
      { unitId: 'u2', tenantId: 't2' },
      { unitId: 'u3', tenantId: 't3' },
    ],
  });
  const sum = preview.reduce((s, a) => s + a.allocatedAmountPaisa, 0);
  assert.equal(sum, 10001);
  assert.deepEqual(
    preview.map((p) => p.allocatedAmountPaisa),
    [3334, 3334, 3333],
  );

  // included_in_rent creates zero tenant charges while creating owner Expense if paidByOwner=true
  let db = createSeedDatabase();
  const expCountBefore = db.expenses.length;
  const chgCountBefore = db.charges.length;

  const incRent = createUtilityBillAndAllocations(db, {
    propertyId: 'prop_1',
    utilityType: 'gas',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    totalAmountPaisa: 216000,
    dueDate: '2026-12-20',
    paidByOwner: true,
    allocationMethod: 'included_in_rent',
    targets: [{ unitId: 'unit_1', tenantId: 'ten_1' }],
  });
  db = incRent.db;
  assert.equal(incRent.createdChargesCount, 0);
  assert.equal(db.charges.length, chgCountBefore);
  assert.equal(db.expenses.length, expCountBefore + 1);

  // Billed utility creates charges & voidUtilityBill reverses owner expense + voids unpaid charges
  const billed = createUtilityBillAndAllocations(db, {
    propertyId: 'prop_1',
    utilityType: 'electricity',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    totalAmountPaisa: 400000,
    dueDate: '2026-12-20',
    paidByOwner: true,
    allocationMethod: 'equal_split',
    targets: [
      { unitId: 'unit_1', tenantId: 'ten_1' },
      { unitId: 'unit_2', tenantId: 'ten_2' },
    ],
  });
  db = billed.db;
  assert.equal(billed.createdChargesCount, 2);
  db = voidUtilityBill(db, billed.bill.id);
  assert.equal(db.utilityBills.find((b) => b.id === billed.bill.id)?.status, 'void');
  assert.equal(
    db.expenses.find((e) => e.id === billed.bill.expenseId)?.status,
    'reversed',
  );
});

test('Staff advance & monthly payroll payout have zero double-counting in expenses', () => {
  let db = createEmptyDatabase();
  const prop = createProperty(db, {
    name: 'পদ্মা নিবাস',
    area: 'বনানী',
    addressLine: 'রোড ১১',
    propertyType: 'residential',
  });
  db = prop.db;
  const st = addStaff(db, {
    fullName: 'মাসুদ করিম',
    phone: '01755555555',
    role: 'guard',
    salaryType: 'monthly',
    baseSalaryPaisa: 1200000, // 12,000 taka
    joiningDate: '2026-01-01',
    propertyId: prop.property.id,
  });
  db = st.db;

  // Give 3,000 taka advance -> creates 3,000 taka expense
  db = recordStaffAdvance(db, {
    staffId: st.staff.id,
    amountPaisa: 300000,
    effectiveDate: '2026-12-05',
    method: 'cash',
  });
  assert.equal(getStaffPendingAdvancePaisa(db, st.staff.id), 300000);

  // Generate Dec payroll -> auto-applies 3,000 advance, netDue = 9,000
  const gen = generateMonthlyPayroll(db, {
    staffId: st.staff.id,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
  });
  db = gen.db;
  assert.equal(gen.record.advanceAppliedPaisa, 300000);
  assert.equal(gen.record.netDuePaisa, 900000);
  assert.equal(getStaffPendingAdvancePaisa(db, st.staff.id), 0);

  // Idempotent second run creates no duplicate
  const gen2 = generateMonthlyPayroll(db, {
    staffId: st.staff.id,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
  });
  assert.equal(gen2.duplicateIgnored, true);

  // Pay remaining 9,000 -> creates 9,000 expense. Total expenses = 3,000 + 9,000 = 12,000!
  const payRes = recordPayrollPayment(db, {
    payrollRecordId: gen.record.id,
    amountPaisa: 900000,
    paymentDate: '2026-12-31',
    method: 'bKash',
    idempotencyKey: 'payr_dec_1',
  });
  db = payRes.db;
  const totalStaffExpenses = db.expenses
    .filter((e) => e.status === 'posted')
    .reduce((s, e) => s + e.amountPaisa, 0);
  assert.equal(totalStaffExpenses, 1200000);

  // Reversing payroll payment restores netDue & reverses expense
  db = reversePayrollPayment(db, payRes.payment.id);
  assert.equal(
    db.payrollRecords.find((r) => r.id === gen.record.id)?.paidAmountPaisa,
    0,
  );
  assert.equal(
    db.expenses
      .filter((e) => e.status === 'posted')
      .reduce((s, e) => s + e.amountPaisa, 0),
    300000,
  );
});

test('Personal finance & paired property<->personal transfers never double-count income/expense', () => {
  let db = createSeedDatabase();
  const accId = db.personalAccounts[0].id;
  const beforeBal = computePersonalAccountBalancePaisa(db, accId);
  const summaryBefore = computePersonalFinanceSummary(db);

  // Transfer ৳5,000 from Property 1 to Personal Cash
  db = transferBetweenPropertyAndPersonal(db, {
    direction: 'property_to_personal',
    propertyId: 'prop_1',
    personalAccountId: accId,
    amountPaisa: 500000,
    date: '2026-12-12',
    method: 'cash',
  });

  const afterBal = computePersonalAccountBalancePaisa(db, accId);
  const summaryAfter = computePersonalFinanceSummary(db);
  assert.equal(afterBal - beforeBal, 500000);
  // Personal income & personal expense totals MUST NOT change for a transfer!
  assert.equal(summaryAfter.personalIncomePaisa, summaryBefore.personalIncomePaisa);
  assert.equal(summaryAfter.personalExpensePaisa, summaryBefore.personalExpensePaisa);
  assert.equal(summaryAfter.transfersInPaisa - summaryBefore.transfersInPaisa, 500000);

  // Actual personal income increases personalIncomePaisa
  const incRes = recordPersonalTransaction(db, {
    accountId: accId,
    transactionType: 'income',
    categoryName: 'ব্যবসা',
    amountPaisa: 800000,
    date: '2026-12-12',
  });
  assert.equal(
    computePersonalFinanceSummary(incRes.db).personalIncomePaisa - summaryAfter.personalIncomePaisa,
    800000,
  );
});

test('Maintenance completion cost links idempotently to one property expense', () => {
  let db = createSeedDatabase();
  const taskRes = createMaintenanceTask(db, {
    propertyId: 'prop_1',
    unitId: 'unit_4',
    title: 'ছাদের লাইট বদলানো',
    priority: 'medium',
    reportedDate: '2026-12-12',
  });
  db = taskRes.db;
  const expCount = db.expenses.length;

  db = recordMaintenanceCompletionCost(db, {
    taskId: taskRes.task.id,
    costPaisa: 120000,
    completedDate: '2026-12-13',
    method: 'cash',
    vendorName: 'রফিক ইলেকট্রিক',
  });
  assert.equal(db.expenses.length, expCount + 1);
  // Updating cost again updates existing linked expense without creating duplicate
  db = recordMaintenanceCompletionCost(db, {
    taskId: taskRes.task.id,
    costPaisa: 150000,
    completedDate: '2026-12-13',
    method: 'cash',
  });
  assert.equal(db.expenses.length, expCount + 1);
  const linkedExp = db.expenses.find(
    (e) => e.id === db.maintenanceTasks.find((t) => t.id === taskRes.task.id)?.expenseId,
  );
  assert.equal(linkedExp?.amountPaisa, 150000);
});

test('CSV export neutralizes formula injection payloads safely', () => {
  assert.equal(sanitizeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assert.equal(sanitizeCsvCell('  +SUM(A1:A2)'), '"\'  +SUM(A1:A2)"');
  assert.equal(sanitizeCsvCell('-1+1'), '"\'-1+1"');
  assert.equal(sanitizeCsvCell('@HYPERLINK("http://evil")'), '"\'@HYPERLINK(""http://evil"")"');
  assert.equal(sanitizeCsvCell('\t=2+2'), '"\'\t=2+2"');

  const csv = buildCsvContent(['নাম', 'নোট'], [['রহিম', '=1+1']]);
  assert.ok(csv.includes('"\'=1+1"'));
});

test('Reminders quiet hours, snooze, and privacy-safe notifications exclude NID', () => {
  let db = createSeedDatabase();
  const alerts = computeDueAlerts(db, '2026-12-15');
  assert.ok(alerts.length >= 2);
  const first = alerts[0];
  const notif = buildPrivacySafeNotificationText(first, 'bn');
  assert.equal(notif.body.includes('4821'), false);
  assert.equal(notif.body.includes('NID'), false);

  db = setReminderStatus(db, {
    reminderType: first.reminderType,
    entityType: first.entityType,
    entityId: first.entityId,
    title: first.titleBn,
    scheduledAt: first.dueDate,
    status: 'snoozed',
    snoozeDays: 5,
    todayIso: '2026-12-15',
  });
  const afterSnooze = computeDueAlerts(db, '2026-12-15');
  assert.equal(afterSnooze.some((a) => a.id === first.id), false);

  const quietNight = new Date('2026-12-15T17:30:00Z'); // 23:30 Asia/Dhaka
  assert.equal(isWithinQuietHours(quietNight, '22:00', '08:00'), true);
});

test('Encrypted document vault + portable v2 backup archive round-trips documents & hash check', async () => {
  resetVaultRecoveryLockForTests();
  let db = createSeedDatabase();
  const rawBytes = new TextEncoder().encode('Rent-Agreement-PDF-Sample-Bytes-2026');
  const docRes = await importEncryptedDocument(db, {
    entityType: 'tenant',
    entityId: 'ten_1',
    category: 'agreement',
    fileName: 'agreement_1A.pdf',
    mimeType: 'application/pdf',
    bytes: rawBytes,
  });
  db = docRes.db;

  const integrity = await verifyDocumentVaultIntegrity(db);
  assert.equal(integrity.verifiedDocs, 1);
  assert.equal(integrity.missingBlobDocIds.length, 0);

  const readBack = await readDecryptedDocumentBytes(docRes.doc);
  assert.equal(new TextDecoder().decode(readBack), 'Rent-Agreement-PDF-Sample-Bytes-2026');

  const envelope = await createPortableBackupArchive(db, 'StrongPass!2026');
  assert.equal(envelope.format, 'nibash-archive-v2');

  const restored = await restorePortableBackupArchive(envelope, 'StrongPass!2026', db);
  assert.equal(restored.restoredDocs, 1);
  assert.equal(restored.corruptedDocs.length, 0);
  const restoredBytes = await readDecryptedDocumentBytes(restored.db.documents[0]);
  assert.equal(new TextDecoder().decode(restoredBytes), 'Rent-Agreement-PDF-Sample-Bytes-2026');

  // Verify unlockAndResetCorruptedVault clears recovery lock cleanly
  const wiped = await unlockAndResetCorruptedVault();
  assert.equal(wiped.properties.length, 0);
  await saveEncryptedDatabase(wiped);
});
