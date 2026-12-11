import React, { useMemo, useState } from 'react';
import {
  getLoanRemainingPaisa,
  recordLoanRepayment,
} from '../core/accounting';
import { formatDateBn, formatTaka, parseTakaInputToPaisa, todayIsoDhaka } from '../core/format';
import { COPY, METHOD_LABELS } from '../core/i18n';
import { exportStatementPdf, exportStatementPng, type StatementCardData } from '../core/statementExport';
import type { AppLanguage, NibashDatabase, PaymentMethod, PersonalLoan } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { ArrowDownRight, ArrowUpRight, FileDown, ImageDown, Plus, RotateCw, Wallet } from 'lucide-react';

interface FinanceDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
}

export const FinanceDesk: React.FC<FinanceDeskProps> = ({
  db,
  lang,
  reducedMotion,
  onUpdateDb,
}) => {
  const t = COPY[lang];
  const [activeTab, setActiveTab] = useState<'loans' | 'expenses' | 'summary'>('summary');

  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(db.loans[0]?.id ?? null);
  const [flippedBack, setFlippedBack] = useState(false);
  const [repayAmount, setRepayAmount] = useState('5000');
  const [repayMethod, setRepayMethod] = useState<PaymentMethod>('cash');

  const [showAddLoan, setShowAddLoan] = useState(false);
  const [personName, setPersonName] = useState('');
  const [phone, setPhone] = useState('');
  const [principalInput, setPrincipalInput] = useState('');
  const [notes, setNotes] = useState('');

  // Expense state
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expCategory, setExpCategory] = useState('অন্যান্য');
  const [expPayee, setExpPayee] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expNotes, setExpNotes] = useState('');

  const selectedLoan = db.loans.find((l) => l.id === selectedLoanId) ?? db.loans[0] ?? null;

  const totalCollectedPaisa = db.payments
    .filter((p) => p.status === 'posted' && p.paymentDirection === 'inflow')
    .reduce((sum, p) => sum + p.amountPaisa, 0);

  const totalExpensesPaisa = db.expenses
    .filter((e) => e.status === 'posted')
    .reduce((sum, e) => sum + e.amountPaisa, 0);

  const totalDepositsPaisa = db.depositEntries
    .filter((d) => d.entryType === 'received')
    .reduce((sum, d) => sum + d.amountPaisa, 0);

  const totalLoansGivenPaisa = db.loans.reduce((sum, l) => sum + l.principalPaisa, 0);

  const loanCards: DeskCardDescriptor[] = db.loans.map((loan, idx) => {
    const remaining = getLoanRemainingPaisa(db, loan.id);
    const repayments = db.loanRepayments.filter((r) => r.loanId === loan.id && r.status === 'posted');
    const lastRepay = repayments[0];
    const isSel = selectedLoan?.id === loan.id;
    const paletteCls = remaining === 0 ? 'card-block-emerald' : idx % 2 === 0 ? 'card-block-plum' : 'card-block-amber';

    return {
      id: loan.id,
      ariaLabel: `${loan.personName} ${formatTaka(remaining)}`,
      render: ({ isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-4 transition-all ${paletteCls} ${
            isDragging || isSel ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <div className="flex items-center justify-center gap-2 text-xs text-[#464E4B]">
            <span>{lang === 'bn' ? 'ব্যক্তিগত লোন' : 'Personal Loan'}</span>
            <span aria-hidden="true">·</span>
            <span>{remaining === 0 ? t.moneyWords.jomaHoyeche : t.moneyWords.baki}</span>
          </div>
          <h3 className="text-lg font-bold text-[#252A28] mt-1">{loan.personName}</h3>
          <p className="text-xl font-bold text-[#252A28] tabular-nums mt-1.5">
            {formatTaka(remaining)}
          </p>
          <p className="text-xs text-[#464E4B] mt-1.5">
            {lastRepay
              ? `${lang === 'bn' ? 'শেষ ফেরত:' : 'Last:'} ${formatTaka(lastRepay.amountPaisa)}`
              : `${lang === 'bn' ? 'আসল:' : 'Principal:'} ${formatTaka(loan.principalPaisa)}`}
          </p>
        </div>
      ),
    };
  });

  const loanStatement: StatementCardData | null = useMemo(() => {
    if (!selectedLoan) return null;
    const remaining = getLoanRemainingPaisa(db, selectedLoan.id);
    const repaidTotal = selectedLoan.principalPaisa - remaining;
    return {
      lang,
      propertyOrLoanLabel: lang === 'bn' ? 'ব্যক্তিগত লোন' : 'Personal Loan',
      personName: selectedLoan.personName,
      periodLabel: `${lang === 'bn' ? 'দেওয়ার তারিখ:' : 'Given:'} ${formatDateBn(
        selectedLoan.givenDate,
        lang,
      )}`,
      generatedDateIso: todayIsoDhaka(),
      lines: [
        {
          label: lang === 'bn' ? 'মোট লোন দেওয়া' : 'Original Principal',
          amountPaisa: selectedLoan.principalPaisa,
          kind: 'charge',
        },
        {
          label: lang === 'bn' ? 'মোট ফেরত পাওয়া' : 'Repaid',
          amountPaisa: repaidTotal,
          kind: 'paid',
        },
        {
          label: lang === 'bn' ? 'এখনও পাওনা' : 'Remaining Owed',
          amountPaisa: remaining,
          kind: 'remaining',
        },
      ],
      closingSentence:
        remaining > 0
          ? lang === 'bn'
            ? `এই ব্যক্তিগত লোনে ${formatTaka(remaining)} ফেরত পাওয়া বাকি আছে।`
            : `Remaining personal loan owed: ${formatTaka(remaining)}.`
          : lang === 'bn'
            ? 'এই ব্যক্তিগত লোন সম্পূর্ণ পরিশোধ হয়েছে।'
            : 'This personal loan is fully repaid.',
      filePrefix: `Loan_${selectedLoan.personName}`,
    };
  }, [db, lang, selectedLoan]);

  return (
    <div className="space-y-8" data-testid="finance-desk">
      {/* Finance Header Banner */}
      <div className="glass-plate-ios p-6 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="title-plaque-25d px-5 py-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#234C46]">
              {lang === 'bn' ? 'ফাইন্যান্স ও হিসাব' : 'Finance & Ledger'}
            </span>
            <h2 className="text-2xl font-bold text-[#153833] mt-0.5">
              {formatTaka(totalCollectedPaisa - totalExpensesPaisa)}
            </h2>
            <p className="text-xs text-[#525B57] mt-1">
              {lang === 'bn' ? 'নিট ক্যাশ ব্যালেন্স (ভাড়া জমা - খরচ)' : 'Net Cash Balance (Inflow - Expenses)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer ${
                activeTab === 'summary' ? 'bg-[#234C46] text-white shadow-md' : 'bg-[#FAF4E6] border border-[#234C46]/25 text-[#252A28]'
              }`}
            >
              {lang === 'bn' ? 'সারসংক্ষেপ' : 'Overview'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('loans')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer ${
                activeTab === 'loans' ? 'bg-[#234C46] text-white shadow-md' : 'bg-[#FAF4E6] border border-[#234C46]/25 text-[#252A28]'
              }`}
            >
              {lang === 'bn' ? 'ব্যক্তিগত লোন' : 'Personal Loans'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('expenses')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold cursor-pointer ${
                activeTab === 'expenses' ? 'bg-[#234C46] text-white shadow-md' : 'bg-[#FAF4E6] border border-[#234C46]/25 text-[#252A28]'
              }`}
            >
              {lang === 'bn' ? 'খরচসমূহ' : 'Expenses'}
            </button>
          </div>
        </div>

        {/* 4 Quick Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card-block-emerald rounded-2xl p-4 space-y-1">
            <span className="text-xs font-semibold text-[#1B4D3E]">
              {lang === 'bn' ? 'মোট ভাড়া জমা' : 'Total Collected'}
            </span>
            <p className="text-xl font-bold text-[#153833] tabular-nums">
              {formatTaka(totalCollectedPaisa)}
            </p>
          </div>

          <div className="card-block-coral rounded-2xl p-4 space-y-1">
            <span className="text-xs font-semibold text-[#5C2419]">
              {lang === 'bn' ? 'মোট খরচ' : 'Total Expenses'}
            </span>
            <p className="text-xl font-bold text-[#4C190E] tabular-nums">
              {formatTaka(totalExpensesPaisa)}
            </p>
          </div>

          <div className="card-block-amber rounded-2xl p-4 space-y-1">
            <span className="text-xs font-semibold text-[#5C410C]">
              {lang === 'bn' ? 'সিকিউরিটি জামানত' : 'Security Deposits'}
            </span>
            <p className="text-xl font-bold text-[#2E2005] tabular-nums">
              {formatTaka(totalDepositsPaisa)}
            </p>
          </div>

          <div className="card-block-indigo rounded-2xl p-4 space-y-1">
            <span className="text-xs font-semibold text-[#1F2E5C]">
              {lang === 'bn' ? 'দেওয়া লোন' : 'Loans Given'}
            </span>
            <p className="text-xl font-bold text-[#15203D] tabular-nums">
              {formatTaka(totalLoansGivenPaisa)}
            </p>
          </div>
        </div>
      </div>

      {activeTab === 'summary' && (
        <div className="space-y-6">
          <div className="desk-header-plaque rounded-2xl p-5 space-y-4">
            <h3 className="text-lg font-bold text-[#252A28]">
              {lang === 'bn' ? 'সাম্প্রতিক আর্থিক লেনদেন' : 'Recent Financial Transactions'}
            </h3>
            <div className="divide-y divide-[#234C46]/10">
              {db.payments.slice(0, 5).map((pay) => {
                const ten = db.tenants.find((t) => t.id === pay.tenantId);
                return (
                  <div key={pay.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[#234C46]/10 flex items-center justify-center text-[#234C46]">
                        <ArrowDownRight className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#252A28]">
                          {ten?.fullName ?? (lang === 'bn' ? 'ভাড়াটিয়া জমা' : 'Tenant Payment')}
                        </p>
                        <p className="text-xs text-[#525B57]">{pay.paymentDate} · {pay.method}</p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-[#144732] tabular-nums">
                      +{formatTaka(pay.amountPaisa)}
                    </span>
                  </div>
                );
              })}

              {db.expenses.slice(0, 5).map((exp) => (
                <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#9C2B20]/10 flex items-center justify-center text-[#9C2B20]">
                      <ArrowUpRight className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#252A28]">{exp.category} — {exp.payee}</p>
                      <p className="text-xs text-[#525B57]">{exp.expenseDate} · {exp.method}</p>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-[#6A2617] tabular-nums">
                    -{formatTaka(exp.amountPaisa)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'loans' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#252A28]">
              {lang === 'bn' ? 'ব্যক্তিগত লোন তালিকা' : 'Personal Loan Board'}
            </h3>
            <button
              type="button"
              onClick={() => setShowAddLoan((v) => !v)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer shadow-md"
            >
              <Plus className="w-4 h-4" />
              <span>{t.actions.addLoan}</span>
            </button>
          </div>

          {showAddLoan && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const paisa = parseTakaInputToPaisa(principalInput);
                if (!personName.trim() || !paisa) return;
                const loan: PersonalLoan = {
                  id: `loan_${Date.now().toString(36)}`,
                  ownerId: db.owner.id,
                  personName: personName.trim(),
                  phone: phone.trim(),
                  principalPaisa: paisa,
                  givenDate: todayIsoDhaka(),
                  notes: notes.trim(),
                  status: 'open',
                  createdAt: new Date().toISOString(),
                };
                await onUpdateDb({
                  ...db,
                  loans: [loan, ...db.loans],
                });
                setSelectedLoanId(loan.id);
                setPersonName('');
                setPhone('');
                setPrincipalInput('');
                setNotes('');
                setShowAddLoan(false);
              }}
              className="card-block-plum rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'ব্যক্তির নাম *' : 'Person Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={personName}
                  onChange={(e) => setPersonName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'ফোন' : 'Phone'}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'লোন টাকা (৳) *' : 'Principal (৳) *'}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={principalInput}
                  onChange={(e) => setPrincipalInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'কার্ড রাখুন' : 'Add Loan'}
              </button>
            </form>
          )}

          {db.loans.length === 0 ? (
            <div className="glass-plate-ios p-8 text-center text-sm text-[#525B57]">
              {t.empty.loans}
            </div>
          ) : (
            <div className="desk-mat-25d rounded-3xl p-4">
              <CardDeskSurface
                kind="loans"
                cards={loanCards}
                cardWidth={264}
                cardHeight={156}
                selectedId={selectedLoan?.id ?? null}
                reducedMotion={reducedMotion}
                onCardSelect={(id) => {
                  setSelectedLoanId(id);
                  setFlippedBack(false);
                }}
                testId="loans-board-surface"
              />
            </div>
          )}

          {selectedLoan && (
            <section className="space-y-5 pt-2">
              <div className="desk-header-plaque rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <h3 className="title-plaque-25d px-4 py-2 text-lg font-bold text-[#1A2220]">
                  {selectedLoan.personName} — {formatTaka(getLoanRemainingPaisa(db, selectedLoan.id))} {lang === 'bn' ? 'পাওনা আছে' : 'remaining'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFlippedBack((f) => !f)}
                  className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#234C46] text-[#234C46] bg-[#FAF4E6] text-sm font-semibold cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                  <span>{flippedBack ? t.actions.flipToFront : t.actions.flipToStatement}</span>
                </button>
              </div>

              {flippedBack && loanStatement ? (
                <div className="card-physical-lifted rounded-3xl p-6 space-y-4">
                  <h4 className="text-2xl font-bold text-[#252A28]">{loanStatement.personName}</h4>
                  <div className="divide-y divide-[#252A28]/10">
                    {loanStatement.lines.map((l, i) => (
                      <div key={i} className="py-2.5 flex justify-between">
                        <span>{l.label}</span>
                        <span className="font-bold tabular-nums">{formatTaka(l.amountPaisa)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => exportStatementPng(loanStatement)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white text-sm font-semibold cursor-pointer"
                    >
                      <ImageDown className="w-4 h-4 inline mr-1.5" /> {t.actions.sharePng}
                    </button>
                    <button
                      type="button"
                      onClick={() => exportStatementPdf(loanStatement)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#234C46] text-[#234C46] text-sm font-semibold cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 inline mr-1.5" /> {t.actions.downloadPdf}
                    </button>
                  </div>
                </div>
              ) : (
                getLoanRemainingPaisa(db, selectedLoan.id) > 0 && (
                  <div className="space-y-4">
                    <div className="card-physical rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium mb-1">
                          {lang === 'bn' ? 'লোন ফেরত পরিমাণ (৳)' : 'Repayment Amount (৳)'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={repayAmount}
                          onChange={(e) => setRepayAmount(e.target.value)}
                          className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xl font-bold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium mb-1">
                          {lang === 'bn' ? 'মাধ্যম' : 'Method'}
                        </label>
                        <select
                          value={repayMethod}
                          onChange={(e) => setRepayMethod(e.target.value as PaymentMethod)}
                          className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                        >
                          {Object.entries(METHOD_LABELS[lang]).map(([k, label]) => (
                            <option key={k} value={k}>{label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <DeliberateDropDeck
                      testId="loan-repay-drop-deck"
                      sentence={lang === 'bn' ? 'লোন ফেরত নিশ্চিত করতে কার্ডটি ড্রপ করুন।' : 'Drop card to record repayment.'}
                      cardTitle={lang === 'bn' ? 'লোন ফেরত' : 'Loan Repayment'}
                      cardSubtitle={selectedLoan.personName}
                      cardAmountText={parseTakaInputToPaisa(repayAmount) ? formatTaka(parseTakaInputToPaisa(repayAmount)!) : undefined}
                      zoneLabel={t.actions.saveDropZone}
                      missedMessage={t.hints.missedDrop}
                      waitingMessage={t.hints.saving}
                      keyboardButtonLabel={t.actions.saveDropZone}
                      reducedMotion={reducedMotion}
                      disabled={!parseTakaInputToPaisa(repayAmount)}
                      onCommit={async (idempotencyKey) => {
                        const paisa = parseTakaInputToPaisa(repayAmount);
                        if (!paisa) return;
                        const res = recordLoanRepayment(db, {
                          loanId: selectedLoan.id,
                          amountPaisa: paisa,
                          repaymentDate: todayIsoDhaka(),
                          method: repayMethod,
                          idempotencyKey,
                        });
                        await onUpdateDb(res.db);
                      }}
                    />
                  </div>
                )
              )}
            </section>
          )}
        </div>
      )}

      {activeTab === 'expenses' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#252A28]">
              {lang === 'bn' ? 'সম্পত্তি ও অন্যান্য খরচ' : 'Property & Operating Expenses'}
            </h3>
            <button
              type="button"
              onClick={() => setShowAddExpense((v) => !v)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer shadow-md"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'bn' ? 'খরচ যোগ করুন' : 'Add Expense'}</span>
            </button>
          </div>

          {showAddExpense && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const paisa = parseTakaInputToPaisa(expAmount);
                if (!expPayee.trim() || !paisa) return;
                const expense = {
                  id: `exp_${Date.now().toString(36)}`,
                  ownerId: db.owner.id,
                  category: expCategory,
                  payee: expPayee.trim(),
                  expenseDate: todayIsoDhaka(),
                  amountPaisa: paisa,
                  method: expMethod,
                  notes: expNotes.trim(),
                  status: 'posted' as const,
                  createdAt: new Date().toISOString(),
                };
                await onUpdateDb({
                  ...db,
                  expenses: [expense, ...db.expenses],
                });
                setExpPayee('');
                setExpAmount('');
                setExpNotes('');
                setShowAddExpense(false);
              }}
              className="card-block-coral rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'বিভাগ' : 'Category'}
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                >
                  <option value="মেরামত">{lang === 'bn' ? 'মেরামত' : 'Repair'}</option>
                  <option value="বিদ্যুৎ/পানি">{lang === 'bn' ? 'বিদ্যুৎ/পানি' : 'Utility'}</option>
                  <option value="স্টাফ বেতন">{lang === 'bn' ? 'স্টাফ বেতন' : 'Staff Salary'}</option>
                  <option value="অন্যান্য">{lang === 'bn' ? 'অন্যান্য' : 'Other'}</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'প্রাপক বা কারণ *' : 'Payee / Purpose *'}
                </label>
                <input
                  type="text"
                  required
                  value={expPayee}
                  onChange={(e) => setExpPayee(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'টাকা (৳) *' : 'Amount (৳) *'}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'সংরক্ষণ' : 'Save Expense'}
              </button>
            </form>
          )}

          <div className="desk-header-plaque rounded-2xl p-5 space-y-4">
            <div className="divide-y divide-[#234C46]/10">
              {db.expenses.length === 0 ? (
                <p className="text-sm text-[#525B57] text-center py-4">{lang === 'bn' ? 'কোনো খরচ নেই' : 'No expenses recorded'}</p>
              ) : (
                db.expenses.map((exp) => (
                  <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#252A28]">{exp.category} — {exp.payee}</p>
                      <p className="text-xs text-[#525B57]">{exp.expenseDate} · {exp.method} {exp.notes ? `· ${exp.notes}` : ''}</p>
                    </div>
                    <span className="text-sm font-bold text-[#6A2617] tabular-nums">
                      -{formatTaka(exp.amountPaisa)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
