import React, { useMemo, useState } from 'react';
import { getTenantBakiPaisa } from '../core/accounting';
import { encryptBytesWithKey, maskNid } from '../core/crypto';
import { formatTaka, parseTakaInputToPaisa, todayIsoDhaka } from '../core/format';
import { COPY } from '../core/i18n';
import { getDeviceKeyBytes } from '../core/storage';
import type { AppLanguage, Lease, NibashDatabase, Tenant } from '../core/types';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { Layers, Plus, Shuffle } from 'lucide-react';

interface TenantsDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
  onOpenTenant: (tenantId: string) => void;
}

const AWAKE_BATCH_SIZE = 12;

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

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [occupation, setOccupation] = useState('');
  const [nidInput, setNidInput] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState(
    db.units.find((u) => u.status === 'vacant')?.id ?? db.units[0]?.id ?? '',
  );
  const [rentInput, setRentInput] = useState('16000');
  const [dueDayInput, setDueDayInput] = useState('5');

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

  const tenantCards: DeskCardDescriptor[] = awakeTenants.map((tenant) => {
    const lease = db.leases.find((l) => l.tenantId === tenant.id && l.status === 'active');
    const unit = lease ? db.units.find((u) => u.id === lease.unitId) : undefined;
    const property = unit ? db.properties.find((p) => p.id === unit.propertyId) : undefined;
    const bakiPaisa = getTenantBakiPaisa(db, tenant.id);

    return {
      id: tenant.id,
      render: () => (
        <button
          type="button"
          onClick={() => onOpenTenant(tenant.id)}
          data-testid={`tenant-card-${tenant.id}`}
          className="w-full h-full text-left card-physical rounded-2xl p-5 hover:border-[#234C46] transition-all cursor-pointer flex flex-col justify-between"
        >
          <div>
            <p className="text-xs text-[#525B57]">
              {property ? `${property.name} · ` : ''}
              {unit ? unit.unitCode : ''}
            </p>
            <h3 className="text-xl font-bold text-[#252A28] mt-1">{tenant.fullName}</h3>
          </div>

          <div className="mt-4 flex items-baseline justify-between gap-2">
            <span
              className={`text-sm font-semibold ${
                bakiPaisa > 0 ? 'text-[#252A28]' : 'text-[#234C46]'
              }`}
            >
              {bakiPaisa > 0 ? t.moneyWords.baki : t.moneyWords.jomaHoyeche}
            </span>
            <span
              className={`text-xl font-bold tabular-nums ${
                bakiPaisa > 0 ? 'text-[#252A28]' : 'text-[#234C46]'
              }`}
            >
              {bakiPaisa > 0
                ? formatTaka(bakiPaisa)
                : formatTaka(lease?.monthlyRentPaisa ?? 0)}
            </span>
          </div>
        </button>
      ),
    };
  });

  return (
    <div className="space-y-6" data-testid="tenants-desk">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#252A28]">
            {lang === 'bn' ? 'মানুষ — ভাড়াটিয়া কার্ডের স্তূপ' : 'Tenants Pile'}
          </h2>
          <p className="text-sm text-[#525B57]">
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
              className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#234C46]/25 text-sm font-semibold text-[#252A28] hover:border-[#234C46] cursor-pointer"
            >
              <Shuffle className="w-4 h-4" />
              <span>{lang === 'bn' ? 'কার্ড ছড়িয়ে দেখুন' : 'Spread Pile'}</span>
            </button>
          )}
          <button
            type="button"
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
          onSubmit={async (e) => {
            e.preventDefault();
            const rentPaisa = parseTakaInputToPaisa(rentInput);
            if (!fullName.trim() || !phone.trim() || !rentPaisa || !selectedUnitId) return;

            const now = new Date().toISOString();
            let nidEncrypted: Tenant['nidEncrypted'];
            let nidMasked: string | undefined;

            if (nidInput.trim()) {
              nidMasked = maskNid(nidInput.trim());
              nidEncrypted = await encryptBytesWithKey(
                new TextEncoder().encode(nidInput.trim()),
                getDeviceKeyBytes(),
              );
            }

            const newTenant: Tenant = {
              id: `ten_${Date.now().toString(36)}`,
              ownerId: db.owner.id,
              fullName: fullName.trim(),
              phone: phone.trim(),
              address: '',
              occupation: occupation.trim(),
              nidMasked,
              nidEncrypted,
              notes: '',
              status: 'active',
              createdAt: now,
              updatedAt: now,
            };

            const dueDay = Math.max(1, Math.min(28, Number.parseInt(dueDayInput, 10) || 5));
            const newLease: Lease = {
              id: `lease_${Date.now().toString(36)}`,
              unitId: selectedUnitId,
              tenantId: newTenant.id,
              startDate: todayIsoDhaka(),
              monthlyRentPaisa: rentPaisa,
              rentDueDay: dueDay,
              securityDepositPaisa: 0,
              status: 'active',
              termsNotes: '',
              createdAt: now,
              updatedAt: now,
            };

            const nextUnits = db.units.map((u) =>
              u.id === selectedUnitId ? { ...u, status: 'occupied' as const, updatedAt: now } : u,
            );

            await onUpdateDb({
              ...db,
              tenants: [newTenant, ...db.tenants],
              leases: [newLease, ...db.leases],
              units: nextUnits,
            });
            setFullName('');
            setPhone('');
            setOccupation('');
            setNidInput('');
            setShowAddTenant(false);
          }}
          className="card-physical rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'ভাড়াটিয়ার নাম *' : 'Tenant Name *'}
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={lang === 'bn' ? 'যেমন: ফরিদুল আলম' : 'Full name'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Phone *'}
            </label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="017XXXXXXXX"
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'খালি ইউনিট *' : 'Unit *'}
            </label>
            <select
              value={selectedUnitId}
              onChange={(e) => setSelectedUnitId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
            >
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
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'মাসিক ভাড়া (৳) *' : 'Monthly Rent (৳) *'}
            </label>
            <input
              type="number"
              min="1"
              required
              value={rentInput}
              onChange={(e) => setRentInput(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'NID নম্বর (এনক্রিপ্টেড থাকবে)' : 'NID (Encrypted)'}
            </label>
            <input
              type="text"
              value={nidInput}
              onChange={(e) => setNidInput(e.target.value)}
              placeholder={lang === 'bn' ? 'ঐচ্ছিক' : 'Optional'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40 tabular-nums"
            />
          </div>

          <div className="flex gap-3">
            <div className="w-24">
              <label className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'তারিখ' : 'Due Day'}
              </label>
              <input
                type="number"
                min="1"
                max="28"
                value={dueDayInput}
                onChange={(e) => setDueDayInput(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40 tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="flex-1 min-h-[44px] mt-auto px-5 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'কার্ড যোগ করুন' : 'Save Tenant'}
            </button>
          </div>
        </form>
      )}

      {activeTenants.length === 0 ? (
        <div className="card-physical rounded-2xl p-8 text-center text-[#525B57]">
          {t.empty.tenants}
        </div>
      ) : (
        <CardDeskSurface
          kind="tenants"
          cards={tenantCards}
          cardWidth={256}
          cardHeight={150}
          reducedMotion={reducedMotion}
          spreadSeed={spreadSeed}
          onCardSelect={(id) => onOpenTenant(id)}
          testId="tenants-pile-surface"
        />
      )}

      {/* Sleeping Deck for >12 cards */}
      {sleepingCount > 0 && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setAwakeLimit((lim) => lim + AWAKE_BATCH_SIZE)}
            className="card-physical card-deck-stack min-h-[52px] inline-flex items-center gap-3 px-6 py-3 rounded-2xl font-semibold text-[#234C46] cursor-pointer"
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
