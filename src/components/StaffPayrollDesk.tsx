import React, { useMemo, useState } from 'react';
import { Banknote, Eye, EyeOff, FileDown, ImageDown, Plus, RotateCcw, UserCheck, UserX } from 'lucide-react';
import { decryptBytesWithKey, encryptBytesWithKey, maskNid } from '../core/crypto';
import {
  currentYearMonthDhaka,
  formatDateBn,
  formatMonthPeriod,
  formatTaka,
  parseTakaInputToPaisa,
  todayIsoDhaka,
} from '../core/format';
import { METHOD_LABELS } from '../core/i18n';
import {
  addStaff,
  generateMonthlyPayroll,
  getStaffPendingAdvancePaisa,
  recordPayrollPayment,
  recordStaffAdvance,
  reversePayrollPayment,
  setStaffPropertyAssignments,
  terminateStaff,
} from '../core/payroll';
import { exportStatementCsv, exportStatementPdf, exportStatementPng, type StatementCardData } from '../core/statementExport';
import { getDeviceKeyBytes } from '../core/storage';
import type { AppLanguage, NibashDatabase, PaymentMethod, StaffRole } from '../core/types';

interface StaffPayrollDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
}

const ROLE_LABELS: Record<AppLanguage, Record<StaffRole, string>> = {
  bn: {
    guard: 'নিরাপত্তা প্রহরী',
    caretaker: 'কেয়ারটেকার',
    cleaner: 'পরিচ্ছন্নতাকর্মী',
    manager: 'ম্যানেজার',
    gardener: 'মালি',
    maintenance: 'মেরামত মিস্ত্রি',
    custom: 'অন্যান্য',
  },
  en: {
    guard: 'Guard',
    caretaker: 'Caretaker',
    cleaner: 'Cleaner',
    manager: 'Manager',
    gardener: 'Gardener',
    maintenance: 'Maintenance',
    custom: 'Custom',
  },
};

export const StaffPayrollDesk: React.FC<StaffPayrollDeskProps> = ({
  db,
  lang,
  onUpdateDb,
}) => {
  const isBn = lang === 'bn';
  const activeProps = useMemo(() => db.properties.filter((p) => p.status !== 'archived'), [db.properties]);

  const [selectedStaffId, setSelectedStaffId] = useState<string>(db.staff[0]?.id ?? '');
  const selectedStaff = db.staff.find((s) => s.id === selectedStaffId) ?? db.staff[0] ?? null;

  // Add Staff form
  const [showAddStaff, setShowAddStaff] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('caretaker');
  const [salaryStr, setSalaryStr] = useState('');
  const [nidInput, setNidInput] = useState('');
  const [assignPropId, setAssignPropId] = useState(activeProps[0]?.id ?? '');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reveal NID state
  const [revealedNid, setRevealedNid] = useState<string | null>(null);
  const [showNid, setShowNid] = useState(false);

  // Advance Payout
  const [advAmountStr, setAdvAmountStr] = useState('');
  const [advMethod, setAdvMethod] = useState<PaymentMethod>('cash');

  // Payroll generation
  const [payrollMonth, setPayrollMonth] = useState(currentYearMonthDhaka());
  const [bonusStr, setBonusStr] = useState('');
  const [deductStr, setDeductStr] = useState('');

  // Net Salary Payment
  const [payAmountStr, setPayAmountStr] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');

  const staffPayrollRecords = useMemo(
    () =>
      selectedStaff
        ? db.payrollRecords.filter((pr) => pr.staffId === selectedStaff.id && pr.status !== 'void')
        : [],
    [db.payrollRecords, selectedStaff],
  );

  const staffPayrollPayments = useMemo(
    () =>
      selectedStaff
        ? db.payrollPayments.filter((pp) => pp.staffId === selectedStaff.id)
        : [],
    [db.payrollPayments, selectedStaff],
  );

  const pendingAdvancePaisa = selectedStaff
    ? getStaffPendingAdvancePaisa(db, selectedStaff.id)
    : 0;

  const latestRecord = staffPayrollRecords[0] ?? null;

  const buildSalaryStatement = (): StatementCardData | null => {
    if (!selectedStaff) return null;
    const rec = latestRecord;
    const netDue = rec ? rec.netDuePaisa : selectedStaff.baseSalaryPaisa;
    const paid = rec ? rec.paidAmountPaisa : 0;
    const remaining = Math.max(0, netDue - paid);
    return {
      lang,
      propertyOrLoanLabel: `${ROLE_LABELS[lang][selectedStaff.role]} · ${isBn ? 'বেতন বিবরণী' : 'Salary Statement'}`,
      personName: selectedStaff.fullName,
      phoneLabel: selectedStaff.phone,
      periodLabel: rec ? formatMonthPeriod(rec.periodStart, lang) : formatMonthPeriod(payrollMonth, lang),
      generatedDateIso: todayIsoDhaka(),
      lines: [
        {
          label: isBn ? 'মূল বেতন' : 'Base Salary',
          amountPaisa: rec ? rec.baseAmountPaisa : selectedStaff.baseSalaryPaisa,
          kind: 'charge',
        },
        ...(rec && rec.bonusPaisa > 0
          ? [{ label: isBn ? 'বোনাস / ওভারটাইম' : 'Bonus / Overtime', amountPaisa: rec.bonusPaisa + rec.overtimePaisa, kind: 'charge' as const }]
          : []),
        ...(rec && rec.advanceAppliedPaisa > 0
          ? [{ label: isBn ? 'অগ্রিম কর্তন' : 'Advance Deducted', amountPaisa: rec.advanceAppliedPaisa, kind: 'advance' as const }]
          : []),
        {
          label: isBn ? 'নিট প্রদেয় বেতন' : 'Net Payable',
          amountPaisa: netDue,
          kind: 'net',
        },
        {
          label: isBn ? 'পরিশোধিত বেতন' : 'Paid Amount',
          amountPaisa: paid,
          kind: 'paid',
        },
      ],
      closingSentence:
        remaining > 0
          ? isBn
            ? `এই মাসে বেতন পরিশোধ বাকি রয়েছে ${formatTaka(remaining)}।`
            : `Remaining salary due: ${formatTaka(remaining)}.`
          : isBn
            ? 'এই মাসের বেতন সম্পূর্ণ পরিশোধ হয়েছে।'
            : 'Salary for this period is fully paid.',
      filePrefix: `Salary_${selectedStaff.fullName}`,
      visibility: { showPhone: true, showUnit: false, showNotes: false, showUtilityLines: false },
    };
  };

  return (
    <div className="space-y-6" data-testid="staff-payroll-desk">
      <div className="desk-header-plaque rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="title-plaque-25d px-4 py-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#1A2220]">
            {isBn ? 'কর্মচারী, বেতন ও অগ্রিম' : 'Staff & Payroll Ledger'}
          </h2>
          <p className="text-xs text-[#464E4B]">
            {isBn
              ? 'প্রহরী, কেয়ারটেকার ও পরিচ্ছন্নতাকর্মীদের বেতন, অগ্রিম ও বাড়ি অনুযায়ী দায়িত্ব।'
              : 'Manage staff advances, deductions, monthly payroll, and salary slips.'}
          </p>
        </div>

        <button
          type="button"
          data-testid="toggle-add-staff-btn"
          onClick={() => setShowAddStaff((v) => !v)}
          className="min-h-[42px] px-4 rounded-xl bg-[#234C46] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{isBn ? 'নতুন কর্মচারী' : 'Add Staff'}</span>
        </button>
      </div>

      {statusNotice && (
        <div className="card-block-emerald rounded-2xl px-4 py-3 text-sm font-bold text-[#144732]">
          {statusNotice}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="card-block-coral rounded-2xl px-4 py-3 text-sm font-bold text-[#6A2617]">
          {errorMsg}
        </div>
      )}

      {/* Add Staff Form */}
      {showAddStaff && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setErrorMsg(null);
            try {
              const baseSalaryPaisa = parseTakaInputToPaisa(salaryStr);
              if (!fullName.trim() || baseSalaryPaisa === null) {
                throw new Error(isBn ? 'নাম এবং সঠিক বেতন দিন' : 'Enter name and valid salary');
              }
              let nidEncrypted;
              let nidMasked;
              if (nidInput.trim()) {
                nidMasked = maskNid(nidInput.trim());
                nidEncrypted = await encryptBytesWithKey(
                  new TextEncoder().encode(nidInput.trim()),
                  getDeviceKeyBytes(),
                );
              }
              const res = addStaff(db, {
                fullName,
                phone,
                role,
                salaryType: 'monthly',
                baseSalaryPaisa,
                joiningDate: todayIsoDhaka(),
                nidMasked,
                nidEncrypted,
                propertyId: assignPropId || undefined,
              });
              await onUpdateDb(res.db);
              setSelectedStaffId(res.staff.id);
              setFullName('');
              setPhone('');
              setSalaryStr('');
              setNidInput('');
              setShowAddStaff(false);
              setStatusNotice(isBn ? `"${res.staff.fullName}" কর্মচারী যুক্ত হয়েছেন।` : 'Staff member added.');
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'কর্মচারী যোগ করা যায়নি');
            }
          }}
          className="card-block-teal rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-bold mb-1">{isBn ? 'নাম *' : 'Full Name *'}</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={isBn ? 'যেমন: আব্দুল খালেক' : 'Staff name'}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{isBn ? 'মোবাইল' : 'Phone'}</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="017XXXXXXXX"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{isBn ? 'পদবি' : 'Role'}</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              {Object.entries(ROLE_LABELS[lang]).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{isBn ? 'মাসিক বেতন (৳) *' : 'Monthly Salary (৳) *'}</label>
            <input
              type="number"
              required
              min="0"
              value={salaryStr}
              onChange={(e) => setSalaryStr(e.target.value)}
              placeholder="12000"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{isBn ? 'দায়িত্বপ্রাপ্ত বাড়ি' : 'Assigned Property'}</label>
            <select
              value={assignPropId}
              onChange={(e) => setAssignPropId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              <option value="">{isBn ? 'সাধারণ' : 'General'}</option>
              {activeProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">{isBn ? 'NID (এনক্রিপ্টেড)' : 'NID (Encrypted)'}</label>
            <input
              type="text"
              value={nidInput}
              onChange={(e) => setNidInput(e.target.value)}
              placeholder={isBn ? 'ঐচ্ছিক' : 'Optional'}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#234C46] text-white font-bold cursor-pointer"
            >
              {isBn ? 'কর্মচারী সংরক্ষণ করুন' : 'Save Staff'}
            </button>
          </div>
        </form>
      )}

      {/* Staff Selector Cards */}
      {db.staff.length === 0 ? (
        <div className="glass-plate-ios p-6 text-center">
          <p className="text-sm font-medium text-[#525B57]">
            {isBn ? 'এখনও কোনো কর্মচারী যুক্ত করা হয়নি।' : 'No staff members added yet.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {db.staff.map((member) => {
            const isSel = selectedStaff?.id === member.id;
            const adv = getStaffPendingAdvancePaisa(db, member.id);
            const isTerminated = member.status === 'terminated';
            return (
              <button
                key={member.id}
                type="button"
                onClick={() => {
                  setSelectedStaffId(member.id);
                  setShowNid(false);
                  setRevealedNid(null);
                }}
                className={`text-left rounded-2xl p-4 transition-all cursor-pointer ${
                  isTerminated ? 'card-block-coral opacity-75' : 'card-block-teal'
                } ${isSel ? 'ring-2 ring-[#234C46] shadow-lg' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#31504A]">
                      {ROLE_LABELS[lang][member.role]} {isTerminated ? `· ${isBn ? 'অব্যাহতিপ্রাপ্ত' : 'Terminated'}` : ''}
                    </p>
                    <h3 className="text-base font-bold text-[#153833] mt-0.5">{member.fullName}</h3>
                  </div>
                  <span className="text-base font-extrabold text-[#153833] tabular-nums">
                    {formatTaka(member.baseSalaryPaisa)}
                  </span>
                </div>
                <p className="text-xs text-[#2D4A45] mt-2 tabular-nums">
                  {member.phone || '—'} {adv > 0 ? `· ${isBn ? 'অগ্রিম বাকি:' : 'Adv:'} ${formatTaka(adv)}` : ''}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Staff Detail + Payroll + Advance */}
      {selectedStaff && (
        <div className="glass-plate-ios p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#234C46]/15 pb-4">
            <div>
              <h3 className="text-xl font-bold text-[#153833]">{selectedStaff.fullName}</h3>
              <p className="text-xs sm:text-sm text-[#46514C] mt-0.5">
                {ROLE_LABELS[lang][selectedStaff.role]} · {isBn ? 'মূল বেতন:' : 'Base:'}{' '}
                <strong className="tabular-nums">{formatTaka(selectedStaff.baseSalaryPaisa)}</strong>
                {pendingAdvancePaisa > 0 && (
                  <> · {isBn ? 'সমন্বয়যোগ্য অগ্রিম:' : 'Pending Advance:'} <strong className="tabular-nums text-[#6A2617]">{formatTaka(pendingAdvancePaisa)}</strong></>
                )}
              </p>

              {(selectedStaff.nidMasked || selectedStaff.nidEncrypted) && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <span>NID: <strong className="font-mono">{showNid ? revealedNid : selectedStaff.nidMasked}</strong></span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (showNid) {
                        setShowNid(false);
                        return;
                      }
                      if (selectedStaff.nidEncrypted) {
                        try {
                          const plain = await decryptBytesWithKey(
                            selectedStaff.nidEncrypted.ivBase64,
                            selectedStaff.nidEncrypted.ciphertextBase64,
                            getDeviceKeyBytes(),
                          );
                          setRevealedNid(new TextDecoder().decode(plain));
                        } catch {
                          setRevealedNid(selectedStaff.nidMasked ?? '••••');
                        }
                      }
                      setShowNid(true);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF4E6] border border-[#234C46]/25 text-[#234C46] font-semibold cursor-pointer"
                  >
                    {showNid ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showNid ? (isBn ? 'লুকান' : 'Hide') : (isBn ? 'দেখুন' : 'Reveal')}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {selectedStaff.status === 'active' && activeProps.length > 0 && (
                <select
                  aria-label={isBn ? 'দায়িত্ব বাড়ি বদলান' : 'Assign property'}
                  value={
                    db.staffAssignments.find((sa) => sa.staffId === selectedStaff.id)?.propertyId ?? ''
                  }
                  onChange={async (e) => {
                    const pid = e.target.value;
                    await onUpdateDb(
                      setStaffPropertyAssignments(
                        db,
                        selectedStaff.id,
                        pid
                          ? [
                              {
                                propertyId: pid,
                                allocationType: 'percentage',
                                allocationValue: 100,
                                startDate: todayIsoDhaka(),
                              },
                            ]
                          : [],
                      ),
                    );
                    setStatusNotice(isBn ? 'দায়িত্বপ্রাপ্ত বাড়ি হালনাগাদ হয়েছে।' : 'Assignment updated.');
                  }}
                  className="min-h-[38px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs font-semibold"
                >
                  <option value="">{isBn ? 'কোনো বাড়ি নির্দিষ্ট নয়' : 'Unassigned'}</option>
                  {activeProps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (100%)
                    </option>
                  ))}
                </select>
              )}

              {selectedStaff.status === 'active' ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateDb(terminateStaff(db, selectedStaff.id, todayIsoDhaka()));
                    setStatusNotice(isBn ? 'কর্মচারী অব্যাহতি হিসেবে আর্কাইভ হয়েছে (পূর্বের হিসাব সুরক্ষিত)।' : 'Staff terminated.');
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/25 text-xs font-bold text-[#6A2617] inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>{isBn ? 'অব্যাহতি দিন' : 'Terminate'}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#6A2617] px-3 py-1.5 rounded-xl bg-[#FCE3DB]">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{isBn ? 'অব্যাহতিপ্রাপ্ত' : 'Terminated'}</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Advance Payout */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                try {
                  const paisa = parseTakaInputToPaisa(advAmountStr);
                  if (!paisa || paisa <= 0) throw new Error(isBn ? 'অগ্রিমের টাকা লিখুন' : 'Enter advance amount');
                  await onUpdateDb(
                    recordStaffAdvance(db, {
                      staffId: selectedStaff.id,
                      amountPaisa: paisa,
                      effectiveDate: todayIsoDhaka(),
                      method: advMethod,
                    }),
                  );
                  setAdvAmountStr('');
                  setStatusNotice(isBn ? 'বেতন অগ্রিম দেওয়া হয়েছে ও খরচ কার্ডে লেখা হয়েছে।' : 'Advance recorded.');
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'অগ্রিম লেখা যায়নি');
                }
              }}
              className="card-block-amber rounded-2xl p-4 space-y-3"
            >
              <h4 className="text-sm font-bold text-[#2E2005]">
                {isBn ? 'বেতন অগ্রিম দিন (Advance)' : 'Give Staff Advance'}
              </h4>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  value={advAmountStr}
                  onChange={(e) => setAdvAmountStr(e.target.value)}
                  placeholder="৳ 3000"
                  className="min-h-[40px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
                />
                <select
                  value={advMethod}
                  onChange={(e) => setAdvMethod(e.target.value as PaymentMethod)}
                  className="min-h-[40px] px-2.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs"
                >
                  {Object.entries(METHOD_LABELS[lang]).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full min-h-[40px] rounded-xl bg-[#234C46] text-white text-xs font-bold cursor-pointer"
              >
                {isBn ? 'অগ্রিম প্রদান নিশ্চিত করুন' : 'Record Advance'}
              </button>
            </form>

            {/* Generate Monthly Payroll */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                try {
                  const [y, m] = payrollMonth.split('-').map((n) => Number.parseInt(n, 10));
                  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
                  const periodStart = `${payrollMonth}-01`;
                  const periodEnd = `${payrollMonth}-${String(lastDay).padStart(2, '0')}`;
                  const res = generateMonthlyPayroll(db, {
                    staffId: selectedStaff.id,
                    periodStart,
                    periodEnd,
                    bonusPaisa: parseTakaInputToPaisa(bonusStr) ?? 0,
                    deductionPaisa: parseTakaInputToPaisa(deductStr) ?? 0,
                  });
                  if (res.duplicateIgnored) {
                    setStatusNotice(isBn ? 'এই মাসের বেতন শিট আগেই তৈরি রয়েছে।' : 'Payroll already generated for this month.');
                  } else {
                    await onUpdateDb(res.db);
                    setBonusStr('');
                    setDeductStr('');
                    setPayAmountStr(String(Math.floor(res.record.netDuePaisa / 100)));
                    setStatusNotice(
                      isBn
                        ? `বেতন শিট তৈরি হয়েছে (নিট প্রদেয়: ${formatTaka(res.record.netDuePaisa)})।`
                        : `Payroll generated (Net due: ${formatTaka(res.record.netDuePaisa)}).`,
                    );
                  }
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'বেতন শিট তৈরি হয়নি');
                }
              }}
              className="card-block-indigo rounded-2xl p-4 space-y-3"
            >
              <h4 className="text-sm font-bold text-[#172347]">
                {isBn ? 'মাসিক বেতন শিট তৈরি করুন' : 'Generate Monthly Payroll'}
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="month"
                  value={payrollMonth}
                  onChange={(e) => setPayrollMonth(e.target.value)}
                  className="min-h-[40px] px-2 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs"
                />
                <input
                  type="number"
                  min="0"
                  value={bonusStr}
                  onChange={(e) => setBonusStr(e.target.value)}
                  placeholder={isBn ? 'বোনাস ৳' : 'Bonus'}
                  className="min-h-[40px] px-2.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs tabular-nums"
                />
                <input
                  type="number"
                  min="0"
                  value={deductStr}
                  onChange={(e) => setDeductStr(e.target.value)}
                  placeholder={isBn ? 'কর্তন ৳' : 'Deduct'}
                  className="min-h-[40px] px-2.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs tabular-nums"
                />
              </div>
              <button
                type="submit"
                data-testid="generate-payroll-btn"
                className="w-full min-h-[40px] rounded-xl bg-[#234C46] text-white text-xs font-bold cursor-pointer"
              >
                {isBn ? 'বেতন শিট তৈরি (অগ্রিম থাকলে স্বয়ংক্রিয় বাদ)' : 'Generate Payroll'}
              </button>
            </form>
          </div>

          {/* Payroll Records & Pay Net */}
          {staffPayrollRecords.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-[#1A2220]">
                {isBn ? 'বেতন শিট ও পরিশোধ' : 'Payroll Records & Payouts'}
              </h4>
              {staffPayrollRecords.map((rec) => {
                const rem = Math.max(0, rec.netDuePaisa - rec.paidAmountPaisa);
                return (
                  <div
                    key={rec.id}
                    className="card-physical rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#525B57]">
                        {formatMonthPeriod(rec.periodStart, lang)} ·{' '}
                        {rem === 0
                          ? isBn
                            ? 'পরিশোধিত'
                            : 'Paid'
                          : isBn
                            ? 'বাকি আছে'
                            : 'Open'}
                      </p>
                      <p className="text-sm font-bold text-[#252A28] tabular-nums">
                        {isBn ? 'নিট প্রদেয়:' : 'Net Due:'} {formatTaka(rec.netDuePaisa)} ·{' '}
                        {isBn ? 'প্রদান:' : 'Paid:'} {formatTaka(rec.paidAmountPaisa)}
                        {rec.advanceAppliedPaisa > 0 && (
                          <span className="text-xs text-[#6A2617]">
                            {' '}({isBn ? 'অগ্রিম বাদ:' : 'Adv:'} {formatTaka(rec.advanceAppliedPaisa)})
                          </span>
                        )}
                      </p>
                    </div>

                    {rem > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          value={payAmountStr || String(Math.floor(rem / 100))}
                          onChange={(e) => setPayAmountStr(e.target.value)}
                          className="w-24 min-h-[38px] px-2.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-sm font-bold tabular-nums"
                        />
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                          className="min-h-[38px] px-2.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs"
                        >
                          {Object.entries(METHOD_LABELS[lang]).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              {lbl}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            setErrorMsg(null);
                            try {
                              const amt =
                                parseTakaInputToPaisa(payAmountStr || String(Math.floor(rem / 100))) ?? rem;
                              const res = recordPayrollPayment(db, {
                                payrollRecordId: rec.id,
                                amountPaisa: amt,
                                paymentDate: todayIsoDhaka(),
                                method: payMethod,
                                idempotencyKey: `ppay_${rec.id}_${Date.now()}`,
                              });
                              await onUpdateDb(res.db);
                              setPayAmountStr('');
                              setStatusNotice(isBn ? 'বেতন প্রদান ও বাড়ির খরচ নথিভুক্ত হয়েছে।' : 'Salary payment recorded.');
                            } catch (err) {
                              setErrorMsg(err instanceof Error ? err.message : 'বেতন প্রদান ব্যর্থ');
                            }
                          }}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#234C46] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          <span>{isBn ? 'বেতন দিন' : 'Pay Salary'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Salary Payment History & Reversal */}
          {staffPayrollPayments.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#525B57]">
                {isBn ? 'বেতন প্রদানের ইতিহাস' : 'Salary Payment History'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {staffPayrollPayments.map((pp) => (
                  <div
                    key={pp.id}
                    className="rounded-xl bg-[#FAF4E6] border border-[#234C46]/15 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs text-[#525B57]">{formatDateBn(pp.paymentDate, lang)}</p>
                      <p className="text-sm font-bold tabular-nums">
                        {formatTaka(pp.amountPaisa)}{' '}
                        {pp.status === 'reversed' && (
                          <span className="text-xs text-[#6A2617]">({isBn ? 'বাতিল' : 'Reversed'})</span>
                        )}
                      </p>
                    </div>
                    {pp.status === 'posted' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateDb(reversePayrollPayment(db, pp.id));
                          setStatusNotice(isBn ? 'বেতন প্রদান বাতিল (Reverse) করা হয়েছে।' : 'Payment reversed.');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#FCE3DB] text-[#6A2617] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isBn ? 'রিভার্স' : 'Reverse'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Export Salary Statement */}
          <div className="flex flex-wrap gap-2.5 pt-2 border-t border-[#234C46]/15">
            <button
              type="button"
              onClick={() => {
                const st = buildSalaryStatement();
                if (st) void exportStatementPng(st);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#234C46] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ImageDown className="w-3.5 h-3.5" />
              <span>{isBn ? 'বেতন স্লিপ (PNG)' : 'Slip PNG'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const st = buildSalaryStatement();
                if (st) void exportStatementPdf(st);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#FAF4E6] border border-[#234C46]/30 text-[#234C46] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{isBn ? 'PDF নামান' : 'Slip PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const st = buildSalaryStatement();
                if (st) exportStatementCsv(st);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-[#FAF4E6] border border-[#234C46]/30 text-[#234C46] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
