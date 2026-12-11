import React, { useMemo, useState } from 'react';
import {
  clearAllLedgerData,
  computeHomeTotals,
  computeHomeTotalsForMonth,
  deleteExpense,
  generateMonthlyRentCharges,
  getTenantsWithBaki,
  recordPropertyExpense,
} from '../core/accounting';
import {
  currentYearMonthDhaka,
  formatDateBn,
  formatMonthPeriod,
  formatTaka,
  parseTakaInputToPaisa,
  todayIsoDhaka,
} from '../core/format';
import { COPY, METHOD_LABELS } from '../core/i18n';
import type { AppLanguage, NibashDatabase, PaymentMethod } from '../core/types';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { Eraser, Plus, Trash2 } from 'lucide-react';

interface HomeDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
  onOpenTenant: (tenantId: string) => void;
}

type HomeFocus = 'baki' | 'khoroch' | 'pawna' | 'joma' | null;

export const HomeDesk: React.FC<HomeDeskProps> = ({
  db,
  lang,
  reducedMotion,
  onUpdateDb,
  onOpenTenant,
}) => {
  const t = COPY[lang];
  const [focus, setFocus] = useState<HomeFocus>('baki');
  const [rentGenNote, setRentGenNote] = useState<string | null>(null);

  // Add Expense form state
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expPropertyId, setExpPropertyId] = useState(db.properties[0]?.id ?? '');
  const [expCategory, setExpCategory] = useState('মেরামত');
  const [expPayee, setExpPayee] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expNotes, setExpNotes] = useState('');
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);

  // Clean fresh start state (clear sample/all records)
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const currentMonth = currentYearMonthDhaka();
  const totals = useMemo(() => computeHomeTotals(db), [db]);
  const monthTotals = useMemo(
    () => computeHomeTotalsForMonth(db, currentMonth),
    [db, currentMonth],
  );
  const tenantsWithBaki = useMemo(() => getTenantsWithBaki(db), [db]);

  const hasAnyRecords =
    db.properties.length > 0 ||
    db.tenants.length > 0 ||
    db.charges.length > 0 ||
    db.loans.length > 0 ||
    db.expenses.length > 0;

  const bakiColorPool = [
    'card-block-coral',
    'card-block-amber',
    'card-block-plum',
    'card-block-teal',
    'card-block-indigo',
  ];

  const homeCards: DeskCardDescriptor[] = [
    {
      id: 'home_pawna',
      ariaLabel: `${t.moneyWords.pawna} ${formatTaka(totals.pawnaPaisa)}`,
      testId: 'home-card-pawna',
      render: ({ isSelected, isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all card-block-amber ${
            isDragging || isSelected ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <p className="text-base font-bold text-[#5C410C]">{t.moneyWords.pawna}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#2E2005] tabular-nums mt-1.5">
            {formatTaka(totals.pawnaPaisa)}
          </p>
          <p className="text-xs font-medium text-[#6B4E15] mt-2">
            {lang === 'bn' ? 'মোট ধার্যকৃত ভাড়া' : 'Total charged rent'}
          </p>
        </div>
      ),
    },
    {
      id: 'home_joma',
      ariaLabel: `${t.moneyWords.jomaHoyeche} ${formatTaka(totals.jomaPaisa)}`,
      testId: 'home-card-joma',
      render: ({ isSelected, isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all card-block-emerald ${
            isDragging || isSelected ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <p className="text-base font-bold text-[#144732]">{t.moneyWords.jomaHoyeche}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#0F3827] tabular-nums mt-1.5">
            {formatTaka(totals.jomaPaisa)}
          </p>
          <p className="text-xs font-medium text-[#1D5940] mt-2">
            {lang === 'bn' ? 'মোট পাওয়া ভাড়া' : 'Cash rent received'}
          </p>
        </div>
      ),
    },
    {
      id: 'home_baki',
      ariaLabel: `${t.moneyWords.baki} ${formatTaka(totals.bakiPaisa)}`,
      testId: 'home-card-baki',
      render: ({ isSelected, isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all card-block-coral ${
            isDragging || isSelected ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <p className="text-base font-bold text-[#6A2617]">{t.moneyWords.baki}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#4C190E] tabular-nums mt-1.5">
            {formatTaka(totals.bakiPaisa)}
          </p>
          <p className="text-xs font-semibold text-[#752E1E] mt-2">
            {tenantsWithBaki.length > 0
              ? lang === 'bn'
                ? `${tenantsWithBaki.length} জন ভাড়াটিয়ার বাকি আছে`
                : `${tenantsWithBaki.length} tenants owe`
              : t.empty.bakiHome}
          </p>
        </div>
      ),
    },
    {
      id: 'home_khoroch',
      ariaLabel: `${t.moneyWords.khoroch} ${formatTaka(totals.khorochPaisa)}`,
      testId: 'home-card-khoroch',
      render: ({ isSelected, isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all card-block-indigo ${
            isDragging || isSelected ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <p className="text-base font-bold text-[#223466]">{t.moneyWords.khoroch}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#172347] tabular-nums mt-1.5">
            {formatTaka(totals.khorochPaisa)}
          </p>
          <p className="text-xs font-medium text-[#2F4580] mt-2">
            {lang === 'bn' ? 'বাড়ির পেছনে মালিকের ব্যয়' : 'Owner property expenses'}
          </p>
        </div>
      ),
    },
  ];

  const bakiPeopleCards: DeskCardDescriptor[] = tenantsWithBaki.map((item, idx) => {
    const paletteClass = bakiColorPool[idx % bakiColorPool.length];
    return {
      id: `baki_person_${item.tenant.id}`,
      ariaLabel: `${item.property?.name ?? ''} ${item.unit?.unitCode ?? ''} ${item.tenant.fullName} ${t.moneyWords.baki} ${formatTaka(item.bakiPaisa)}`,
      render: ({ isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-4 transition-all ${paletteClass} ${
            isDragging ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <p className="text-xs font-medium text-[#3F4643]">
            {item.property?.name ?? ''} {item.unit ? `· ${item.unit.unitCode}` : ''}
          </p>
          <p className="text-lg font-bold text-[#252A28] mt-1">{item.tenant.fullName}</p>
          <div className="mt-2.5 flex items-baseline justify-center gap-2">
            <span className="text-xs font-semibold text-[#4B534F]">{t.moneyWords.baki}</span>
            <span className="text-xl font-bold text-[#252A28] tabular-nums">
              {formatTaka(item.bakiPaisa)}
            </span>
          </div>
        </div>
      ),
    };
  });

  const monthlySummaryCards = [
    {
      key: 'pawna' as const,
      label: t.moneyWords.pawna,
      amount: monthTotals.pawnaPaisa,
      blockCls: 'card-block-amber',
      titleColor: 'text-[#5C410C]',
      valColor: 'text-[#2E2005]',
    },
    {
      key: 'joma' as const,
      label: t.moneyWords.jomaHoyeche,
      amount: monthTotals.jomaPaisa,
      blockCls: 'card-block-emerald',
      titleColor: 'text-[#144732]',
      valColor: 'text-[#0F3827]',
    },
    {
      key: 'baki' as const,
      label: t.moneyWords.baki,
      amount: monthTotals.bakiPaisa,
      blockCls: 'card-block-coral',
      titleColor: 'text-[#6A2617]',
      valColor: 'text-[#4C190E]',
    },
    {
      key: 'khoroch' as const,
      label: t.moneyWords.khoroch,
      amount: monthTotals.khorochPaisa,
      blockCls: 'card-block-indigo',
      titleColor: 'text-[#223466]',
      valColor: 'text-[#172347]',
    },
  ];

  return (
    <div className="space-y-7" data-testid="home-desk">
      {/* Start Clean Strip (Reset demo / clear all data) */}
      {hasAnyRecords && (
        <div className="glass-plaque-ios px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#1E2522]">
            {lang === 'bn'
              ? 'নিজের আসল হিসাব দিয়ে শুরু করতে চাইলে সব নমুনা বা পুরনো তথ্য এক ক্লিকে মুছে খালি খাতা করতে পারবেন।'
              : 'Want a blank ledger? Clear existing records anytime.'}
          </p>
          {!confirmClearAll ? (
            <button
              type="button"
              data-testid="home-clear-all-btn"
              onClick={() => setConfirmClearAll(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#6A2617]/30 text-sm font-semibold text-[#6A2617] hover:bg-[#FCE3DB] cursor-pointer"
            >
              <Eraser className="w-4 h-4" />
              <span>{lang === 'bn' ? 'সব তথ্য মুছে খালি করুন' : 'Start Empty Ledger'}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[#6A2617]">
                {lang === 'bn' ? 'সব বাড়ি, মানুষ, ভাড়া ও লোন মুছবেন?' : 'Clear everything?'}
              </span>
              <button
                type="button"
                data-testid="home-confirm-clear-all-btn"
                onClick={async () => {
                  await onUpdateDb(clearAllLedgerData(db));
                  setConfirmClearAll(false);
                }}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#6A2617] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'bn' ? 'হ্যাঁ, সব মুছুন' : 'Yes, Clear All'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs font-semibold text-[#252A28] cursor-pointer"
              >
                {t.actions.cancel}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 1. টোটাল সামারি — iPhone Frosted Glass Plate */}
      <section
        className="glass-plate-ios p-4 sm:p-5 space-y-4"
        data-testid="home-total-summary-glass"
      >
        <div className="text-center">
          <h2 className="text-lg sm:text-xl font-bold text-[#1A2220] tracking-tight">
            {lang === 'bn' ? 'টোটাল সামারি' : 'Total Summary'}
          </h2>
          <p className="text-xs font-medium text-[#2E3835]">
            {lang === 'bn'
              ? 'সব মাস ও বাড়ি মিলিয়ে সম্পূর্ণ হিসাব'
              : 'All-time ledger across all buildings'}
          </p>
        </div>

        <CardDeskSurface
          kind="home"
          cards={homeCards}
          cardWidth={232}
          cardHeight={160}
          selectedId={focus ? `home_${focus}` : null}
          reducedMotion={reducedMotion}
          onCardSelect={(id) => {
            const key = id.replace('home_', '') as HomeFocus;
            setFocus(key);
          }}
          testId="home-cards-surface"
        />
      </section>

      {/* 2. এই মাসের সামারি — iPhone Frosted Glass Plate */}
      <section
        className="glass-plate-ios p-4 sm:p-5 space-y-4"
        data-testid="home-monthly-summary-glass"
      >
        <div className="text-center">
          <h2 className="text-lg sm:text-xl font-bold text-[#1A2220] tracking-tight">
            {lang === 'bn'
              ? `এই মাসের সামারি · ${formatMonthPeriod(currentMonth, lang)}`
              : `This Month Summary · ${formatMonthPeriod(currentMonth, lang)}`}
          </h2>
          <p className="text-xs font-medium text-[#2E3835]">
            {lang === 'bn'
              ? 'চলতি মাসের ভাড়া, আদায়, বাকি এবং খরচের সংক্ষিপ্ত চিত্র'
              : 'Current month charges, collections, due and expenses'}
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {monthlySummaryCards.map((item) => (
            <button
              key={item.key}
              type="button"
              data-testid={`month-summary-${item.key}`}
              onClick={() => setFocus(item.key)}
              className={`${item.blockCls} rounded-2xl p-4 sm:p-5 text-center transition-transform hover:-translate-y-0.5 active:translate-y-0.5 cursor-pointer flex flex-col items-center justify-center`}
            >
              <span className={`text-xs sm:text-sm font-bold ${item.titleColor}`}>
                {item.label}
              </span>
              <span className={`text-xl sm:text-2xl font-bold tabular-nums mt-1 ${item.valColor}`}>
                {formatTaka(item.amount)}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* 3. যাঁদের ভাড়া বাকি রয়েছে — iPhone Frosted Glass Plate */}
      {focus === 'baki' && (
        <section
          className="glass-plate-ios p-4 sm:p-6 space-y-4"
          data-testid="home-baki-glass-box"
        >
          <div className="text-center">
            <h2 className="text-lg sm:text-xl font-bold text-[#1A2220]">
              {lang === 'bn' ? 'যাঁদের ভাড়া বাকি রয়েছে' : 'Tenants with Unpaid Rent'}
            </h2>
            <p className="text-sm font-medium text-[#2E3835] mt-0.5">
              {lang === 'bn'
                ? 'কার্ডটি নাড়িয়ে বা চাপ দিয়ে সরাসরি জমা নিন'
                : 'Push or tap a person card to record payment'}
            </p>
          </div>

          {tenantsWithBaki.length === 0 ? (
            <div className="card-block-emerald rounded-2xl p-6 text-center font-medium text-[#144732] max-w-md mx-auto">
              {hasAnyRecords
                ? t.empty.bakiHome
                : lang === 'bn'
                  ? 'খাতা এখন একদম খালি আছে — উপর থেকে বাড়ি বা মানুষ যোগ করা শুরু করুন।'
                  : 'Ledger is empty — add buildings or people to begin.'}
            </div>
          ) : (
            <CardDeskSurface
              kind="tenants"
              cards={bakiPeopleCards}
              cardWidth={246}
              cardHeight={146}
              reducedMotion={reducedMotion}
              onCardSelect={(id) => {
                const tenantId = id.replace('baki_person_', '');
                onOpenTenant(tenantId);
              }}
              testId="home-baki-spill"
            />
          )}
        </section>
      )}

      {focus === 'pawna' && (
        <section className="glass-plate-ios p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#1A2220]">
              {formatMonthPeriod(currentMonth, lang)} · {t.actions.generateRent}
            </h2>
            <p className="text-sm text-[#2E3835] mt-1">
              {lang === 'bn'
                ? 'প্রিপেইড নিয়মে এই মাসের ভাড়া তৈরি হবে ও থাকলে অগ্রিম থেকে স্বয়ংক্রিয়ভাবে সমন্বয় হবে।'
                : 'Prepaid monthly charges are created safely and auto-apply available advance.'}
            </p>
            {rentGenNote && (
              <p className="text-sm font-semibold text-[#234C46] mt-2">{rentGenNote}</p>
            )}
          </div>
          <button
            type="button"
            data-testid="generate-rent-btn"
            onClick={async () => {
              const res = generateMonthlyRentCharges(db, currentMonth, todayIsoDhaka());
              await onUpdateDb(res.db);
              setRentGenNote(
                res.createdCount > 0
                  ? lang === 'bn'
                    ? `${res.createdCount}টি নতুন মাসের ভাড়া কার্ড তৈরি হয়েছে।`
                    : `${res.createdCount} monthly rent charges created.`
                  : lang === 'bn'
                    ? 'এই মাসের ভাড়া কার্ড আগেই তৈরি করা আছে।'
                    : 'All active rent charges for this month already exist.',
              );
            }}
            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
          >
            {t.actions.generateRent}
          </button>
        </section>
      )}

      {focus === 'joma' && (
        <section className="glass-plate-ios p-4 sm:p-6 space-y-4">
          <div className="text-center">
            <h2 className="text-xl font-bold text-[#1A2220]">
              {lang === 'bn' ? 'সাম্প্রতিক জমা কার্ড' : 'Recent Payments'}
            </h2>
          </div>
          {db.payments.length === 0 ? (
            <div className="card-block-emerald rounded-2xl p-6 text-center text-[#144732] font-medium">
              {lang === 'bn' ? 'এখনও কোনো ভাড়া জমা হয়নি।' : 'No payments recorded yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {db.payments.slice(0, 6).map((pay, idx) => {
                const tenant = db.tenants.find((x) => x.id === pay.tenantId);
                const colorCls = idx % 2 === 0 ? 'card-block-emerald' : 'card-block-teal';
                const staggerCls = !reducedMotion
                  ? idx % 2 === 0
                    ? 'sm:-translate-x-1 sm:-rotate-1'
                    : 'sm:translate-x-1 sm:rotate-1'
                  : '';
                return (
                  <button
                    key={pay.id}
                    type="button"
                    onClick={() => tenant && onOpenTenant(tenant.id)}
                    className={`text-center ${colorCls} ${staggerCls} rounded-2xl p-5 hover:scale-[1.02] transition-transform cursor-pointer`}
                  >
                    <div className="flex items-center justify-center gap-2 text-xs text-[#2E4E43]">
                      <span>
                        {pay.status === 'reversed' ? t.moneyWords.ferot : t.moneyWords.jomaHoyeche}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateBn(pay.paymentDate, lang)}</span>
                    </div>
                    <p className="text-lg font-bold text-[#252A28] mt-1">{tenant?.fullName ?? ''}</p>
                    <p className="text-xl font-bold text-[#144732] tabular-nums mt-2">
                      {formatTaka(pay.amountPaisa)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {focus === 'khoroch' && (
        <section className="glass-plate-ios p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-[#1A2220]">
              {lang === 'bn' ? 'বাড়ির খরচ কার্ড' : 'Property Expenses'}
            </h2>
            <button
              type="button"
              onClick={() => setShowAddExpense((v) => !v)}
              className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.actions.addExpense}</span>
            </button>
          </div>

          {showAddExpense && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const paisa = parseTakaInputToPaisa(expAmount);
                if (!paisa || !expPayee.trim()) return;
                const next = recordPropertyExpense(db, {
                  propertyId: expPropertyId || undefined,
                  category: expCategory,
                  payee: expPayee,
                  expenseDate: todayIsoDhaka(),
                  amountPaisa: paisa,
                  method: expMethod,
                  notes: expNotes,
                });
                await onUpdateDb(next);
                setExpPayee('');
                setExpAmount('');
                setExpNotes('');
                setShowAddExpense(false);
              }}
              className="card-block-indigo rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'বাড়ি' : 'Building'}
                </label>
                <select
                  value={expPropertyId}
                  onChange={(e) => setExpPropertyId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                >
                  <option value="">{lang === 'bn' ? 'সাধারণ খরচ' : 'General'}</option>
                  {db.properties
                    .filter((p) => p.status === 'active')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'খাত ও প্রাপক' : 'Category & Payee'}
                </label>
                <input
                  type="text"
                  required
                  value={expPayee}
                  onChange={(e) => setExpPayee(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: মিস্ত্রি করিম' : 'Payee name'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'খরচ (৳)' : 'Amount (৳)'}
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="1500"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                >
                  <option value="মেরামত">মেরামত</option>
                  <option value="পরিষ্কার-পরিচ্ছন্নতা">পরিষ্কার</option>
                  <option value="ট্যাক্স">ট্যাক্স</option>
                  <option value="অন্যান্য">অন্যান্য</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
                >
                  {lang === 'bn' ? 'লিখুন' : 'Save'}
                </button>
              </div>
            </form>
          )}

          {db.expenses.length === 0 ? (
            <div className="card-block-indigo rounded-2xl p-6 text-center text-[#223466] font-medium">
              {lang === 'bn' ? 'কোনো খরচ লেখা নেই।' : 'No expenses recorded.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {db.expenses.map((exp, idx) => {
                const prop = db.properties.find((p) => p.id === exp.propertyId);
                const colorCls = idx % 2 === 0 ? 'card-block-indigo' : 'card-block-plum';
                const staggerCls = !reducedMotion
                  ? idx % 2 === 0
                    ? 'sm:-translate-x-1 sm:-rotate-1'
                    : 'sm:translate-x-1 sm:rotate-1'
                  : '';
                const isConfirming = confirmDeleteExpId === exp.id;

                return (
                  <div
                    key={exp.id}
                    className={`${colorCls} ${staggerCls} rounded-2xl p-5 space-y-2 text-center`}
                  >
                    <div className="flex items-center justify-center gap-2 text-xs text-[#3C4663]">
                      <span>{prop ? prop.name : exp.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateBn(exp.expenseDate, lang)}</span>
                    </div>
                    <p className="text-base font-bold text-[#252A28]">{exp.payee}</p>
                    <p className="text-xl font-bold text-[#172347] tabular-nums">
                      {formatTaka(exp.amountPaisa)}
                    </p>
                    <p className="text-xs text-[#3C4663]">
                      {exp.category} · {METHOD_LABELS[lang][exp.method]}
                      {exp.notes ? ` · ${exp.notes}` : ''}
                    </p>
                    <div className="pt-2">
                      {!isConfirming ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteExpId(exp.id)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF4E6]/85 border border-[#6A2617]/25 text-xs font-semibold text-[#6A2617] hover:bg-[#FCE3DB] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                        </button>
                      ) : (
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await onUpdateDb(deleteExpense(db, exp.id));
                              setConfirmDeleteExpId(null);
                            }}
                            className="min-h-[36px] px-3 py-1 rounded-xl bg-[#6A2617] text-white text-xs font-bold cursor-pointer"
                          >
                            {lang === 'bn' ? 'নিশ্চিত মুছুন' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteExpId(null)}
                            className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#FAF4E6] text-xs font-medium cursor-pointer"
                          >
                            {t.actions.cancel}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
