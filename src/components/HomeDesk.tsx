import React, { useMemo, useState } from 'react';
import {
  computeHomeTotals,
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
import { Plus } from 'lucide-react';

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

  const totals = useMemo(() => computeHomeTotals(db), [db]);
  const tenantsWithBaki = useMemo(() => getTenantsWithBaki(db), [db]);
  const currentMonth = currentYearMonthDhaka();

  const homeCards: DeskCardDescriptor[] = [
    {
      id: 'home_pawna',
      render: ({ isSelected }) => (
        <button
          type="button"
          onClick={() => setFocus(focus === 'pawna' ? null : 'pawna')}
          className={`w-full h-full text-left rounded-2xl p-6 transition-all cursor-pointer ${
            isSelected ? 'card-physical-lifted' : 'card-physical'
          }`}
        >
          <p className="text-base font-medium text-[#525B57]">{t.moneyWords.pawna}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#252A28] tabular-nums mt-2">
            {formatTaka(totals.pawnaPaisa)}
          </p>
          <p className="text-xs text-[#525B57] mt-3">
            {lang === 'bn' ? 'ধার্যকৃত মোট ভাড়া' : 'Total charged rent'}
          </p>
        </button>
      ),
    },
    {
      id: 'home_joma',
      render: ({ isSelected }) => (
        <button
          type="button"
          onClick={() => setFocus(focus === 'joma' ? null : 'joma')}
          className={`w-full h-full text-left rounded-2xl p-6 transition-all cursor-pointer ${
            isSelected ? 'card-physical-lifted' : 'card-physical'
          }`}
        >
          <p className="text-base font-semibold text-[#234C46]">{t.moneyWords.jomaHoyeche}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#234C46] tabular-nums mt-2">
            {formatTaka(totals.jomaPaisa)}
          </p>
          <p className="text-xs text-[#525B57] mt-3">
            {lang === 'bn' ? 'হাতে পাওয়া ভাড়া' : 'Cash rent received'}
          </p>
        </button>
      ),
    },
    {
      id: 'home_baki',
      render: ({ isSelected }) => (
        <button
          type="button"
          onClick={() => setFocus(focus === 'baki' ? null : 'baki')}
          data-testid="home-card-baki"
          className={`w-full h-full text-left rounded-2xl p-6 transition-all cursor-pointer ${
            isSelected ? 'card-physical-lifted' : 'card-physical'
          }`}
        >
          <p className="text-base font-medium text-[#252A28]">{t.moneyWords.baki}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#252A28] tabular-nums mt-2">
            {formatTaka(totals.bakiPaisa)}
          </p>
          <p className="text-xs text-[#234C46] font-medium mt-3">
            {tenantsWithBaki.length > 0
              ? lang === 'bn'
                ? `${tenantsWithBaki.length} জন ভাড়াটিয়ার বাকি আছে`
                : `${tenantsWithBaki.length} tenants owe`
              : t.empty.bakiHome}
          </p>
        </button>
      ),
    },
    {
      id: 'home_khoroch',
      render: ({ isSelected }) => (
        <button
          type="button"
          onClick={() => setFocus(focus === 'khoroch' ? null : 'khoroch')}
          data-testid="home-card-khoroch"
          className={`w-full h-full text-left rounded-2xl p-6 transition-all cursor-pointer ${
            isSelected ? 'card-physical-lifted' : 'card-physical'
          }`}
        >
          <p className="text-base font-medium text-[#525B57]">{t.moneyWords.khoroch}</p>
          <p className="text-2xl sm:text-3xl font-bold text-[#252A28] tabular-nums mt-2">
            {formatTaka(totals.khorochPaisa)}
          </p>
          <p className="text-xs text-[#525B57] mt-3">
            {lang === 'bn' ? 'বাড়ির পেছনে মালিকের ব্যয়' : 'Owner property expenses'}
          </p>
        </button>
      ),
    },
  ];

  const bakiPeopleCards: DeskCardDescriptor[] = tenantsWithBaki.map((item) => ({
    id: `baki_person_${item.tenant.id}`,
    render: () => (
      <button
        type="button"
        onClick={() => onOpenTenant(item.tenant.id)}
        className="w-full h-full text-left card-physical rounded-2xl p-5 hover:border-[#234C46] transition-all cursor-pointer"
      >
        <p className="text-xs text-[#525B57]">
          {item.property?.name ?? ''} {item.unit ? `· ${item.unit.unitCode}` : ''}
        </p>
        <p className="text-lg font-bold text-[#252A28] mt-1">{item.tenant.fullName}</p>
        <div className="mt-3 flex items-baseline justify-between">
          <span className="text-sm text-[#525B57]">{t.moneyWords.baki}</span>
          <span className="text-xl font-bold text-[#252A28] tabular-nums">
            {formatTaka(item.bakiPaisa)}
          </span>
        </div>
      </button>
    ),
  }));

  return (
    <div className="space-y-8" data-testid="home-desk">
      {/* Four Floating Home Cards */}
      <CardDeskSurface
        kind="home"
        cards={homeCards}
        cardWidth={240}
        cardHeight={164}
        selectedId={focus ? `home_${focus}` : null}
        reducedMotion={reducedMotion}
        onCardSelect={(id) => {
          const key = id.replace('home_', '') as HomeFocus;
          setFocus(key);
        }}
        testId="home-cards-surface"
      />

      {/* Pulled Card Spillout */}
      {focus === 'baki' && (
        <section className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-[#252A28]">
              {lang === 'bn' ? 'যাঁদের ভাড়া বাকি রয়েছে' : 'Tenants with Unpaid Rent'}
            </h2>
            <span className="text-sm text-[#525B57]">
              {lang === 'bn'
                ? 'কার্ডে চাপ দিলে সরাসরি জমা নেওয়া যাবে'
                : 'Select a person card to record payment'}
            </span>
          </div>

          {tenantsWithBaki.length === 0 ? (
            <div className="card-physical rounded-2xl p-6 text-[#525B57]">{t.empty.bakiHome}</div>
          ) : (
            <CardDeskSurface
              kind="tenants"
              cards={bakiPeopleCards}
              cardWidth={246}
              cardHeight={142}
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
        <section className="card-physical rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#252A28]">
              {formatMonthPeriod(currentMonth, lang)} · {t.actions.generateRent}
            </h2>
            <p className="text-sm text-[#525B57] mt-1">
              {lang === 'bn'
                ? 'একই মাসে দুবার চাপলেও ডাবল ভাড়া তৈরি হবে না।'
                : 'Safe to run twice — duplicate rent charges are prevented.'}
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
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-[#252A28]">
            {lang === 'bn' ? 'সাম্প্রতিক জমা কার্ড' : 'Recent Payments'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {db.payments.slice(0, 6).map((pay) => {
              const tenant = db.tenants.find((x) => x.id === pay.tenantId);
              return (
                <button
                  key={pay.id}
                  type="button"
                  onClick={() => tenant && onOpenTenant(tenant.id)}
                  className="text-left card-physical rounded-2xl p-5 hover:border-[#234C46] cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs text-[#525B57]">
                    <span>
                      {pay.status === 'reversed' ? t.moneyWords.ferot : t.moneyWords.jomaHoyeche}
                    </span>
                    <span>{formatDateBn(pay.paymentDate, lang)}</span>
                  </div>
                  <p className="text-lg font-bold text-[#252A28] mt-1">{tenant?.fullName ?? ''}</p>
                  <p className="text-xl font-bold text-[#234C46] tabular-nums mt-2">
                    {formatTaka(pay.amountPaisa)}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {focus === 'khoroch' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-[#252A28]">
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
              className="card-physical rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'বাড়ি' : 'Building'}
                </label>
                <select
                  value={expPropertyId}
                  onChange={(e) => setExpPropertyId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40 tabular-nums"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {db.expenses.map((exp) => {
              const prop = db.properties.find((p) => p.id === exp.propertyId);
              return (
                <div key={exp.id} className="card-physical rounded-2xl p-5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#525B57]">
                    <span>{prop ? prop.name : exp.category}</span>
                    <span>{formatDateBn(exp.expenseDate, lang)}</span>
                  </div>
                  <p className="text-base font-bold text-[#252A28]">{exp.payee}</p>
                  <p className="text-xl font-bold text-[#252A28] tabular-nums">
                    {formatTaka(exp.amountPaisa)}
                  </p>
                  <p className="text-xs text-[#525B57]">
                    {exp.category} · {METHOD_LABELS[lang][exp.method]}
                    {exp.notes ? ` · ${exp.notes}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
