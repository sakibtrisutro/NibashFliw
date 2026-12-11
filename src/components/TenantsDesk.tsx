import React, { useMemo, useState } from 'react';
import {
  addTenantPrepaidOnboarding,
  deleteTenantCascade,
  getTenantAdvancePaisa,
  getTenantBakiPaisa,
} from '../core/accounting';
import { encryptBytesWithKey, maskNid } from '../core/crypto';
import {
  currentYearMonthDhaka,
  formatTaka,
  parseTakaInputToPaisa,
  todayIsoDhaka,
} from '../core/format';
import { COPY } from '../core/i18n';
import { getDeviceKeyBytes } from '../core/storage';
import type { AppLanguage, NibashDatabase, Tenant } from '../core/types';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { Layers, Plus, Shuffle, Trash2 } from 'lucide-react';

interface TenantsDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
  onOpenTenant: (tenantId: string) => void;
}

const AWAKE_BATCH_SIZE = 12;

const TENANT_CARD_PALETTES = [
  'card-block-teal',
  'card-block-amber',
  'card-block-emerald',
  'card-block-coral',
  'card-block-indigo',
  'card-block-plum',
] as const;

export const TenantsDesk: React.FC<TenantsDeskProps> = ({
  db,
  lang,
  reducedMotion,
  onUpdateDb,
  onOpenTenant,
}) => {
  const t = COPY[lang];
  const [spreadSeed, setSpreadSeed] = useState(0);
  const [awakeLimit, setAwakeLimit] = useState(AWAKE_BATCH_SIZE);
  const [showAddTenant, setShowAddTenant] = useState(false);
  const [confirmDeleteTenantId, setConfirmDeleteTenantId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [occupation, setOccupation] = useState('');
  const [nidInput, setNidInput] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState(
    db.units.find((u) => u.status === 'vacant')?.id ?? '',
  );
  const [rentInput, setRentInput] = useState('');
  const [advanceInput, setAdvanceInput] = useState('');
  const [depositInput, setDepositInput] = useState('');
  const [dueDayInput, setDueDayInput] = useState('5');
  const [prepaidFirstMonth, setPrepaidFirstMonth] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const activeTenants = useMemo(
    () => db.tenants.filter((ten) => ten.status === 'active'),
    [db.tenants],
  );

  const awakeTenants = activeTenants.slice(0, awakeLimit);
  const sleepingCount = Math.max(0, activeTenants.length - awakeTenants.length);

  const vacantUnits = useMemo(
    () => db.units.filter((u) => u.status === 'vacant'),
    [db.units],
  );

  const tenantCards: DeskCardDescriptor[] = awakeTenants.map((tenant, idx) => {
    const lease = db.leases.find((l) => l.tenantId === tenant.id && l.status === 'active');
    const unit = lease ? db.units.find((u) => u.id === lease.unitId) : undefined;
    const property = unit ? db.properties.find((p) => p.id === unit.propertyId) : undefined;
    const bakiPaisa = getTenantBakiPaisa(db, tenant.id);
    const advancePaisa = getTenantAdvancePaisa(db, tenant.id);
    const paletteClass = TENANT_CARD_PALETTES[idx % TENANT_CARD_PALETTES.length];

    const primaryLabel =
      bakiPaisa > 0
        ? t.moneyWords.baki
        : advancePaisa > 0 && !lease
          ? t.moneyWords.ogrim
          : lease
            ? t.moneyWords.jomaHoyeche
            : lang === 'bn'
              ? 'যুক্ত মানুষ'
              : 'Person';

    const primaryAmount =
      bakiPaisa > 0
        ? formatTaka(bakiPaisa)
        : advancePaisa > 0
          ? formatTaka(advancePaisa)
          : lease
            ? formatTaka(lease.monthlyRentPaisa)
            : '৳ 0';

    return {
      id: tenant.id,
      ariaLabel: `${tenant.fullName} ${primaryLabel} ${primaryAmount}`,
      testId: `tenant-card-${tenant.id}`,
      render: ({ isDragging }) => (
        <div
          className={`relative w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all ${paletteClass} ${
            isDragging ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <button
            type="button"
            data-nested-action="true"
            data-testid={`delete-tenant-btn-${tenant.id}`}
            aria-label={lang === 'bn' ? `${tenant.fullName} মুছুন` : `Delete ${tenant.fullName}`}
            onClick={(e) => {
              e.stopPropagation();
              setConfirmDeleteTenantId(tenant.id);
            }}
            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-[#FAF4E6]/85 border border-[#6A2617]/25 text-[#6A2617] hover:bg-[#FCE3DB] flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <p className="text-xs font-medium text-[#3F4643]">
            {property && unit
              ? `${property.name} · ${unit.unitCode}`
              : lang === 'bn'
                ? 'ইউনিট ছাড়া যুক্ত'
                : 'No unit assigned'}
          </p>
          <h3 className="text-xl font-bold text-[#252A28] mt-1">{tenant.fullName}</h3>

          <div className="mt-3 flex items-baseline justify-center gap-2">
            <span
              className={`text-sm font-semibold ${
                bakiPaisa > 0 ? 'text-[#752E1E]' : 'text-[#144732]'
              }`}
            >
              {primaryLabel}
            </span>
            <span
              className={`text-xl font-bold tabular-nums ${
                bakiPaisa > 0 ? 'text-[#4C190E]' : 'text-[#144732]'
              }`}
            >
              {primaryAmount}
            </span>
          </div>
          {advancePaisa > 0 && lease && (
            <p className="text-[11px] font-semibold text-[#234C46] mt-1 tabular-nums">
              {t.moneyWords.ogrim}: {formatTaka(advancePaisa)}
            </p>
          )}
        </div>
      ),
    };
  });

  return (
    <div className="space-y-6" data-testid="tenants-desk">
      <div className="desk-header-plaque rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#252A28]">
            {lang === 'bn' ? 'মানুষ — ভাড়াটিয়া কার্ডের স্তূপ' : 'Tenants Pile'}
          </h2>
          <p className="text-sm text-[#434B48]">
            {lang === 'bn'
              ? 'কার্ডে চাপ দিলে সামনের ও পেছনের (হিসাব পাতা) পিঠ খুলবে।'
              : 'Select a tenant card to collect rent or flip to their statement.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!reducedMotion && activeTenants.length > 1 && (
            <button
              type="button"
              onClick={() => setSpreadSeed((s) => s + 1)}
              className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#234C46]/30 text-sm font-semibold text-[#252A28] hover:border-[#234C46] cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>{lang === 'bn' ? 'কার্ড ছড়িয়ে দেখুন' : 'Spread Pile'}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="toggle-add-tenant-btn"
            onClick={() => setShowAddTenant((v) => !v)}
            className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t.actions.addTenant}</span>
          </button>
        </div>
      </div>

      {showAddTenant && (
        <form
          data-testid="add-tenant-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setFormError(null);
            if (!fullName.trim() || !phone.trim()) {
              setFormError(lang === 'bn' ? 'নাম এবং মোবাইল নম্বর লিখুন।' : 'Enter name and phone.');
              return;
            }

            const parsedRent = rentInput.trim() ? parseTakaInputToPaisa(rentInput) : null;
            if (rentInput.trim() && (!parsedRent || parsedRent <= 0)) {
              setFormError(lang === 'bn' ? 'সঠিক মাসিক ভাড়া লিখুন।' : 'Invalid rent amount.');
              return;
            }
            if (parsedRent && !selectedUnitId) {
              setFormError(
                lang === 'bn'
                  ? 'মাসিক ভাড়া ধার্য করতে একটি ইউনিট বাছুন, অথবা মাসিক ভাড়া খালি রাখুন।'
                  : 'Select a unit for monthly rent, or leave monthly rent blank.',
              );
              return;
            }

            const parsedAdvance = advanceInput.trim()
              ? parseTakaInputToPaisa(advanceInput) ?? 0
              : 0;
            const parsedDeposit = depositInput.trim()
              ? parseTakaInputToPaisa(depositInput) ?? 0
              : 0;

            let nidEncrypted: Tenant['nidEncrypted'];
            let nidMasked: string | undefined;

            if (nidInput.trim()) {
              nidMasked = maskNid(nidInput.trim());
              nidEncrypted = await encryptBytesWithKey(
                new TextEncoder().encode(nidInput.trim()),
                getDeviceKeyBytes(),
              );
            }

            const dueDay = Math.max(1, Math.min(28, Number.parseInt(dueDayInput, 10) || 5));

            const { db: nextDb } = addTenantPrepaidOnboarding(db, {
              fullName,
              phone,
              occupation,
              nidMasked,
              nidEncrypted,
              unitId: selectedUnitId || undefined,
              monthlyRentPaisa: parsedRent ?? undefined,
              rentDueDay: dueDay,
              advancePaisa: parsedAdvance > 0 ? parsedAdvance : undefined,
              securityDepositPaisa: parsedDeposit > 0 ? parsedDeposit : undefined,
              prepaidFirstMonth,
              yearMonth: currentYearMonthDhaka(),
              todayIso: todayIsoDhaka(),
            });

            await onUpdateDb(nextDb);
            setFullName('');
            setPhone('');
            setOccupation('');
            setNidInput('');
            setRentInput('');
            setAdvanceInput('');
            setDepositInput('');
            setSelectedUnitId('');
            setShowAddTenant(false);
          }}
          className="card-block-teal rounded-2xl p-6 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
            <div>
              <label htmlFor="tenant-name-input" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'মানুষ / ভাড়াটিয়ার নাম *' : 'Person / Tenant Name *'}
              </label>
              <input
                id="tenant-name-input"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={lang === 'bn' ? 'যেমন: ফরিদুল আলম' : 'Full name'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              />
            </div>

            <div>
              <label htmlFor="tenant-phone-input" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Phone *'}
              </label>
              <input
                id="tenant-phone-input"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="tenant-unit-select" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'ইউনিট (ঐচ্ছিক)' : 'Unit (Optional)'}
              </label>
              <select
                id="tenant-unit-select"
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              >
                <option value="">
                  {lang === 'bn' ? 'কোনো ইউনিট নয় (শুধু মানুষ)' : 'No unit (Person only)'}
                </option>
                {(vacantUnits.length > 0 ? vacantUnits : db.units).map((u) => {
                  const prop = db.properties.find((p) => p.id === u.propertyId);
                  return (
                    <option key={u.id} value={u.id}>
                      {prop?.name ?? ''} · {u.unitCode} ({u.status === 'vacant' ? t.hints.vacant : t.hints.occupied})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="tenant-rent-input" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'মাসিক ভাড়া (৳) — ঐচ্ছিক' : 'Monthly Rent (৳) — Optional'}
              </label>
              <input
                id="tenant-rent-input"
                type="number"
                min="0"
                value={rentInput}
                onChange={(e) => setRentInput(e.target.value)}
                placeholder={lang === 'bn' ? 'যেমন: 16000 (না দিলেও চলবে)' : 'Optional'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="tenant-advance-input" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'অগ্রিম জমা (৳) — ঐচ্ছিক' : 'Advance (৳) — Optional'}
              </label>
              <input
                id="tenant-advance-input"
                type="number"
                min="0"
                value={advanceInput}
                onChange={(e) => setAdvanceInput(e.target.value)}
                placeholder={lang === 'bn' ? 'যেমন: 32000' : 'Optional'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="tenant-deposit-input" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'জামানত (৳) — ঐচ্ছিক' : 'Security Deposit (৳) — Optional'}
              </label>
              <input
                id="tenant-deposit-input"
                type="number"
                min="0"
                value={depositInput}
                onChange={(e) => setDepositInput(e.target.value)}
                placeholder={lang === 'bn' ? 'আলাদা জামানত' : 'Optional'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="tenant-nid-input" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'NID নম্বর (এনক্রিপ্টেড থাকবে)' : 'NID (Encrypted)'}
              </label>
              <input
                id="tenant-nid-input"
                type="text"
                value={nidInput}
                onChange={(e) => setNidInput(e.target.value)}
                placeholder={lang === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="tenant-due-day" className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'মাসিক ভাড়ার তারিখ (1-28)' : 'Due Day (1-28)'}
              </label>
              <input
                id="tenant-due-day"
                type="number"
                min="1"
                max="28"
                value={dueDayInput}
                onChange={(e) => setDueDayInput(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>

            <button
              type="submit"
              data-testid="save-tenant-btn"
              className="w-full min-h-[44px] px-5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
            >
              {lang === 'bn' ? 'কার্ড যোগ করুন' : 'Save Card'}
            </button>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm font-medium text-[#153833] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={prepaidFirstMonth}
              onChange={(e) => setPrepaidFirstMonth(e.target.checked)}
              className="w-4 h-4 accent-[#234C46]"
            />
            <span>
              {lang === 'bn'
                ? 'প্রিপেইড নিয়মে এই মাসের ভাড়া এখনই তৈরি করুন (থাকলে অগ্রিম থেকে সমন্বয় হবে)'
                : 'Generate current month prepaid rent immediately (auto-applies advance)'}
            </span>
          </label>

          {formError && (
            <p className="text-sm font-semibold text-[#752E1E]" role="alert">
              {formError}
            </p>
          )}
        </form>
      )}

      {confirmDeleteTenantId && (
        <div
          data-testid="confirm-delete-tenant-box"
          className="card-block-coral rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <p className="text-base font-bold text-[#4C190E]">
            {lang === 'bn'
              ? `"${db.tenants.find((x) => x.id === confirmDeleteTenantId)?.fullName ?? ''}" ও এর সব ভাড়া/অগ্রিম হিসাব মুছে ফেলবেন? (থাকলে ইউনিটটি খালি হয়ে যাবে)`
              : 'Permanently delete this person and free any occupied unit?'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid="confirm-delete-tenant-yes"
              onClick={async () => {
                await onUpdateDb(deleteTenantCascade(db, confirmDeleteTenantId));
                setConfirmDeleteTenantId(null);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6A2617] text-white text-sm font-bold cursor-pointer"
            >
              {lang === 'bn' ? 'হ্যাঁ, মানুষ মুছুন' : 'Confirm Delete'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteTenantId(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF4E6] text-sm font-semibold cursor-pointer"
            >
              {t.actions.cancel}
            </button>
          </div>
        </div>
      )}

      {activeTenants.length === 0 ? (
        <div className="card-block-amber rounded-2xl p-8 text-center text-[#5C410C] font-medium">
          {t.empty.tenants}
        </div>
      ) : (
        <div className="desk-mat-25d rounded-3xl p-4 sm:p-5">
          <CardDeskSurface
            kind="tenants"
            cards={tenantCards}
            cardWidth={256}
            cardHeight={154}
            reducedMotion={reducedMotion}
            spreadSeed={spreadSeed}
            onCardSelect={(id) => onOpenTenant(id)}
            testId="tenants-pile-surface"
          />
        </div>
      )}

      {/* Sleeping Deck for >12 cards */}
      {sleepingCount > 0 && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setAwakeLimit((lim) => lim + AWAKE_BATCH_SIZE)}
            className="card-block-amber card-deck-stack min-h-[52px] inline-flex items-center gap-3 px-6 py-3 rounded-2xl font-semibold text-[#2E2005] cursor-pointer"
          >
            <Layers className="w-5 h-5" />
            <span>
              {lang === 'bn'
                ? `ডেকে আরও ${sleepingCount}টি কার্ড আছে — খুলুন`
                : `Open next batch (${sleepingCount} sleeping in deck)`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
