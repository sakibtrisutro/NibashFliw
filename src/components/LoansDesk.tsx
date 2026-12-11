import React, { useMemo, useState } from 'react';
import {
  deleteLoanCascade,
  getLoanRemainingPaisa,
  recordLoanRepayment,
} from '../core/accounting';
import { formatDateBn, formatTaka, parseTakaInputToPaisa, todayIsoDhaka } from '../core/format';
import { COPY, METHOD_LABELS } from '../core/i18n';
import { exportStatementPdf, exportStatementPng, type StatementCardData } from '../core/statementExport';
import type { AppLanguage, NibashDatabase, PaymentMethod, PersonalLoan } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { FileDown, ImageDown, Plus, RotateCw, Trash2 } from 'lucide-react';

interface LoansDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
}

export const LoansDesk: React.FC<LoansDeskProps> = ({
  db,
  lang,
  reducedMotion,
  onUpdateDb,
}) => {
  const t = COPY[lang];
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(db.loans[0]?.id ?? null);
  const [flippedBack, setFlippedBack] = useState(false);

  const [repayAmount, setRepayAmount] = useState('5000');
  const [repayMethod, setRepayMethod] = useState<PaymentMethod>('cash');

  const [showAddLoan, setShowAddLoan] = useState(false);
  const [personName, setPersonName] = useState('');
  const [phone, setPhone] = useState('');
  const [principalInput, setPrincipalInput] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDeleteLoanId, setConfirmDeleteLoanId] = useState<string | null>(null);

  const selectedLoan = db.loans.find((l) => l.id === selectedLoanId) ?? db.loans[0] ?? null;

  const loanColorPool = ['card-block-plum', 'card-block-amber', 'card-block-indigo', 'card-block-teal'];

  const loanCards: DeskCardDescriptor[] = db.loans.map((loan, idx) => {
    const remaining = getLoanRemainingPaisa(db, loan.id);
    const repayments = db.loanRepayments.filter(
      (r) => r.loanId === loan.id && r.status === 'posted',
    );
    const lastRepay = repayments[0];
    const isSel = selectedLoan?.id === loan.id;
    const paletteCls = remaining === 0 ? 'card-block-emerald' : loanColorPool[idx % loanColorPool.length];

    return {
      id: loan.id,
      ariaLabel: `${loan.personName} ${formatTaka(remaining)}`,
      render: ({ isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all ${paletteCls} ${
            isDragging || isSel ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <div className="flex items-center justify-center gap-2 text-xs text-[#464E4B]">
            <span>{lang === 'bn' ? 'ব্যক্তিগত লোন' : 'Personal Loan'}</span>
            <span aria-hidden="true">·</span>
            <span>{remaining === 0 ? t.moneyWords.jomaHoyeche : t.moneyWords.baki}</span>
          </div>
          <h3 className="text-xl font-bold text-[#252A28] mt-1">{loan.personName}</h3>
          <p className="text-2xl font-bold text-[#252A28] tabular-nums mt-2">
            {formatTaka(remaining)}
          </p>
          <p className="text-xs text-[#464E4B] mt-2">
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
    <div className="space-y-8" data-testid="loans-desk">
      <div className="desk-header-plaque rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#252A28]">
            {lang === 'bn' ? 'ব্যক্তিগত লোন বোর্ড' : 'Personal Loans Board'}
          </h2>
          <p className="text-sm text-[#464E4B]">
            {lang === 'bn'
              ? 'বাড়ি ভাড়ার হিসাব থেকে সম্পূর্ণ আলাদা — লোন ফেরত ভাড়া জমার মধ্যে যুক্ত হয় না।'
              : 'Strictly separate from property rent totals.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddLoan((v) => !v)}
          className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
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
        <div className="card-physical rounded-2xl p-8 text-center text-[#525B57]">{t.empty.loans}</div>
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
          <div className="desk-header-plaque rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl font-bold text-[#252A28]">
              {selectedLoan.personName} —{' '}
              {formatTaka(getLoanRemainingPaisa(db, selectedLoan.id))}{' '}
              {lang === 'bn' ? 'পাওনা আছে' : 'remaining'}
            </h3>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setFlippedBack((f) => !f)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#234C46] text-[#234C46] bg-[#FAF4E6] text-sm font-semibold cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                <span>{flippedBack ? t.actions.flipToFront : t.actions.flipToStatement}</span>
              </button>
              <button
                type="button"
                data-testid="delete-loan-btn"
                onClick={() =>
                  setConfirmDeleteLoanId(
                    confirmDeleteLoanId === selectedLoan.id ? null : selectedLoan.id,
                  )
                }
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-sm font-semibold text-[#6A2617] hover:bg-[#F5C5B6] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{lang === 'bn' ? 'লোন মুছুন' : 'Delete Loan'}</span>
              </button>
            </div>
          </div>

          {confirmDeleteLoanId === selectedLoan.id && (
            <div className="card-block-coral rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold text-[#4C190E]">
                {lang === 'bn'
                  ? `"${selectedLoan.personName}"-এর এই লোন কার্ড মুছে ফেলবেন?`
                  : `Delete loan card for "${selectedLoan.personName}"?`}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateDb(deleteLoanCascade(db, selectedLoan.id));
                    setConfirmDeleteLoanId(null);
                    setSelectedLoanId(null);
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#6A2617] text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'হ্যাঁ, মুছুন' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteLoanId(null)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] text-xs font-semibold cursor-pointer"
                >
                  {t.actions.cancel}
                </button>
              </div>
            </div>
          )}

          {flippedBack && loanStatement ? (
            <div className="card-physical-lifted rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[#234C46]/15 pb-3">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-[#234C46]">{t.appName}</span>
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#B89A62]" />
                </div>
                <span className="text-sm text-[#525B57]">{formatDateBn(todayIsoDhaka(), lang)}</span>
              </div>
              <p className="text-sm text-[#525B57]">{loanStatement.propertyOrLoanLabel}</p>
              <h4 className="text-2xl font-bold text-[#252A28]">{loanStatement.personName}</h4>
              <div className="divide-y divide-[#252A28]/10">
                {loanStatement.lines.map((l, i) => (
                  <div key={i} className="py-2.5 flex justify-between">
                    <span>{l.label}</span>
                    <span className="font-bold tabular-nums">{formatTaka(l.amountPaisa)}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => exportStatementPng(loanStatement)}
                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
                >
                  <ImageDown className="w-4 h-4" />
                  <span>{t.actions.sharePng}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportStatementPdf(loanStatement)}
                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2 rounded-xl border border-[#234C46] text-[#234C46] font-semibold cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>{t.actions.downloadPdf}</span>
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
                      className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40 text-xl font-bold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      {lang === 'bn' ? 'মাধ্যম' : 'Method'}
                    </label>
                    <select
                      value={repayMethod}
                      onChange={(e) => setRepayMethod(e.target.value as PaymentMethod)}
                      className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
                    >
                      {Object.entries(METHOD_LABELS[lang]).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <DeliberateDropDeck
                  testId="loan-repay-drop-deck"
                  sentence={
                    parseTakaInputToPaisa(repayAmount)
                      ? lang === 'bn'
                        ? `${formatTaka(parseTakaInputToPaisa(repayAmount)!)} ${selectedLoan.personName}-এর লোন থেকে কমবে।`
                        : `${formatTaka(parseTakaInputToPaisa(repayAmount)!)} will reduce ${selectedLoan.personName}'s loan.`
                      : lang === 'bn'
                        ? 'টাকার পরিমাণ লিখুন।'
                        : 'Enter amount.'
                  }
                  cardTitle={lang === 'bn' ? 'লোন ফেরত' : 'Loan Repayment'}
                  cardSubtitle={selectedLoan.personName}
                  cardAmountText={
                    parseTakaInputToPaisa(repayAmount)
                      ? formatTaka(parseTakaInputToPaisa(repayAmount)!)
                      : undefined
                  }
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
  );
};
