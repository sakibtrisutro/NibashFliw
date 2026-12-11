import React, { useMemo, useState } from 'react';
import { getTenantBakiPaisa } from '../core/accounting';
import { formatTaka } from '../core/format';
import { COPY } from '../core/i18n';
import type { AppLanguage, NibashDatabase, Property, Unit } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { Plus } from 'lucide-react';

interface BuildingsDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
  onOpenTenant: (tenantId: string) => void;
}

export const BuildingsDesk: React.FC<BuildingsDeskProps> = ({
  db,
  lang,
  reducedMotion,
  onUpdateDb,
  onOpenTenant,
}) => {
  const t = COPY[lang];
  const activeBuildings = useMemo(
    () => db.properties.filter((p) => p.status === 'active'),
    [db.properties],
  );
  const [selectedPropId, setSelectedPropId] = useState<string | null>(
    activeBuildings[0]?.id ?? null,
  );
  const [showAddBuilding, setShowAddBuilding] = useState(false);
  const [bName, setBName] = useState('');
  const [bArea, setBArea] = useState('');

  const [showAddUnit, setShowAddUnit] = useState(false);
  const [uCode, setUCode] = useState('');
  const [uFloor, setUFloor] = useState('');
  const [uType, setUType] = useState<Unit['unitType']>('flat');

  const [archiveTargetId, setArchiveTargetId] = useState<string | null>(null);

  const selectedProperty = activeBuildings.find((p) => p.id === selectedPropId) ?? activeBuildings[0] ?? null;

  const buildingCards: DeskCardDescriptor[] = activeBuildings.map((prop) => {
    const units = db.units.filter((u) => u.propertyId === prop.id && u.status !== 'archived');
    const occupiedCount = units.filter((u) => u.status === 'occupied').length;
    const isCurrent = selectedProperty?.id === prop.id;

    return {
      id: prop.id,
      render: ({ nudge }) => (
        <div
          onClick={() => {
            setSelectedPropId(prop.id);
            nudge(0, -18);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedPropId(prop.id);
            }
          }}
          className={`w-full h-full rounded-2xl p-5 cursor-pointer transition-all ${
            isCurrent ? 'card-physical-lifted' : 'card-physical card-deck-stack'
          }`}
        >
          <p className="text-xs font-medium text-[#525B57]">{prop.area}</p>
          <h3 className="text-xl font-bold text-[#252A28] mt-1">{prop.name}</h3>
          <p className="text-sm text-[#234C46] font-semibold mt-4 tabular-nums">
            {lang === 'bn'
              ? `${occupiedCount}/${units.length} ইউনিট ভাড়া আছে`
              : `${occupiedCount}/${units.length} units occupied`}
          </p>
        </div>
      ),
    };
  });

  const dealtUnits = useMemo(() => {
    if (!selectedProperty) return [];
    return db.units.filter(
      (u) => u.propertyId === selectedProperty.id && u.status !== 'archived',
    );
  }, [db.units, selectedProperty]);

  const unitCards: DeskCardDescriptor[] = dealtUnits.map((unit) => {
    const activeLease = db.leases.find((l) => l.unitId === unit.id && l.status === 'active');
    const tenant = activeLease
      ? db.tenants.find((x) => x.id === activeLease.tenantId)
      : undefined;
    const bakiPaisa = tenant ? getTenantBakiPaisa(db, tenant.id) : 0;
    const firstName = tenant ? tenant.fullName.split(' ')[0] : '';

    return {
      id: unit.id,
      render: () => (
        <button
          type="button"
          onClick={() => tenant && onOpenTenant(tenant.id)}
          className="w-full h-full text-left card-physical rounded-2xl p-5 hover:border-[#234C46] transition-all cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-lg font-bold text-[#234C46]">{unit.unitCode}</span>
            <span className="text-xs text-[#525B57]">{unit.floorLabel}</span>
          </div>
          <p className="text-base font-semibold text-[#252A28] mt-2">
            {tenant ? firstName : t.hints.vacant}
          </p>
          <p className="text-sm font-bold text-[#252A28] tabular-nums mt-2">
            {tenant
              ? bakiPaisa > 0
                ? `${t.moneyWords.baki} ${formatTaka(bakiPaisa)}`
                : t.moneyWords.jomaHoyeche
              : lang === 'bn'
                ? 'ভাড়া দেওয়ার জন্য প্রস্তুত'
                : 'Ready to lease'}
          </p>
        </button>
      ),
    };
  });

  return (
    <div className="space-y-8" data-testid="buildings-desk">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-[#252A28]">
          {lang === 'bn' ? 'বাড়ি সমূহ' : 'Buildings'}
        </h2>
        <button
          type="button"
          onClick={() => setShowAddBuilding((v) => !v)}
          className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t.actions.addBuilding}</span>
        </button>
      </div>

      {showAddBuilding && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!bName.trim() || !bArea.trim()) return;
            const now = new Date().toISOString();
            const prop: Property = {
              id: `prop_${Date.now().toString(36)}`,
              ownerId: db.owner.id,
              name: bName.trim(),
              area: bArea.trim(),
              addressLine: bArea.trim(),
              propertyType: 'residential',
              notes: '',
              status: 'active',
              createdAt: now,
              updatedAt: now,
            };
            await onUpdateDb({
              ...db,
              properties: [...db.properties, prop],
            });
            setSelectedPropId(prop.id);
            setBName('');
            setBArea('');
            setShowAddBuilding(false);
          }}
          className="card-physical rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'বাড়ির নাম' : 'Building Name'}
            </label>
            <input
              type="text"
              required
              value={bName}
              onChange={(e) => setBName(e.target.value)}
              placeholder={lang === 'bn' ? 'যেমন: শাপলা মঞ্জিল' : 'Shapla Manzil'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'এলাকা' : 'Area'}
            </label>
            <input
              type="text"
              required
              value={bArea}
              onChange={(e) => setBArea(e.target.value)}
              placeholder={lang === 'bn' ? 'যেমন: মিরপুর ১০, ঢাকা' : 'Mirpur 10, Dhaka'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
            />
          </div>
          <button
            type="submit"
            className="min-h-[48px] px-5 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'বাড়ি যোগ করুন' : 'Save Building'}
          </button>
        </form>
      )}

      {activeBuildings.length === 0 ? (
        <div className="card-physical rounded-2xl p-8 text-center space-y-4">
          <p className="text-lg text-[#525B57]">{t.empty.buildings}</p>
        </div>
      ) : (
        <CardDeskSurface
          kind="buildings"
          cards={buildingCards}
          cardWidth={268}
          cardHeight={148}
          selectedId={selectedProperty?.id ?? null}
          reducedMotion={reducedMotion}
          onCardSelect={(id) => setSelectedPropId(id)}
          testId="buildings-row-surface"
        />
      )}

      {/* Dealt Unit Deck from Selected Building */}
      {selectedProperty && (
        <section className="space-y-4 pt-4 border-t border-[#234C46]/15">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xl font-bold text-[#252A28]">
                {selectedProperty.name} — {lang === 'bn' ? 'ইউনিট সমূহ' : 'Units'}
              </h3>
              <p className="text-sm text-[#525B57]">{selectedProperty.area}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowAddUnit((v) => !v)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#234C46] text-[#234C46] text-sm font-semibold hover:bg-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.actions.addUnit}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setArchiveTargetId(
                    archiveTargetId === selectedProperty.id ? null : selectedProperty.id,
                  )
                }
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#252A28]/25 text-sm font-medium text-[#252A28] hover:bg-white cursor-pointer"
              >
                {t.actions.archiveDropZone}
              </button>
            </div>
          </div>

          {showAddUnit && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!uCode.trim() || !uFloor.trim()) return;
                const now = new Date().toISOString();
                const unit: Unit = {
                  id: `unit_${Date.now().toString(36)}`,
                  propertyId: selectedProperty.id,
                  unitCode: uCode.trim().toUpperCase(),
                  floorLabel: uFloor.trim(),
                  unitType: uType,
                  status: 'vacant',
                  notes: '',
                  createdAt: now,
                  updatedAt: now,
                };
                await onUpdateDb({
                  ...db,
                  units: [...db.units, unit],
                });
                setUCode('');
                setUFloor('');
                setShowAddUnit(false);
              }}
              className="card-physical rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-4 items-end"
            >
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'ইউনিট কোড' : 'Unit Code'}
                </label>
                <input
                  type="text"
                  required
                  value={uCode}
                  onChange={(e) => setUCode(e.target.value)}
                  placeholder="3A"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'তলা' : 'Floor'}
                </label>
                <input
                  type="text"
                  required
                  value={uFloor}
                  onChange={(e) => setUFloor(e.target.value)}
                  placeholder={lang === 'bn' ? '৪র্থ তলা' : '4th Floor'}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'ধরন' : 'Type'}
                </label>
                <select
                  value={uType}
                  onChange={(e) => setUType(e.target.value as Unit['unitType'])}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#F3F0E8]/40"
                >
                  <option value="flat">{lang === 'bn' ? 'ফ্ল্যাট' : 'Flat'}</option>
                  <option value="shop">{lang === 'bn' ? 'দোকান' : 'Shop'}</option>
                  <option value="parking">{lang === 'bn' ? 'পার্কিং' : 'Parking'}</option>
                </select>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'ইউনিট রাখুন' : 'Add Unit'}
              </button>
            </form>
          )}

          {/* Shallow Archive Drawer (deliberate drop + confirm, never swipe-to-delete) */}
          {archiveTargetId === selectedProperty.id && (
            <DeliberateDropDeck
              testId="archive-building-deck"
              sentence={
                lang === 'bn'
                  ? `বাড়ি "${selectedProperty.name}" আর্কাইভ করলে পুরনো হিসাব নষ্ট হবে না, শুধু তালিকা থেকে সরে থাকবে।`
                  : `Archiving "${selectedProperty.name}" hides it without deleting historical ledger records.`
              }
              cardTitle={selectedProperty.name}
              cardSubtitle={selectedProperty.area}
              zoneLabel={t.actions.archiveDropZone}
              missedMessage={t.hints.missedDrop}
              waitingMessage={t.hints.saving}
              keyboardButtonLabel={t.actions.archiveDropZone}
              reducedMotion={reducedMotion}
              onCommit={async () => {
                const next = {
                  ...db,
                  properties: db.properties.map((p) =>
                    p.id === selectedProperty.id ? { ...p, status: 'archived' as const } : p,
                  ),
                };
                await onUpdateDb(next);
                setArchiveTargetId(null);
                setSelectedPropId(null);
              }}
            />
          )}

          {dealtUnits.length === 0 ? (
            <div className="card-physical rounded-2xl p-6 text-[#525B57]">{t.empty.units}</div>
          ) : (
            <CardDeskSurface
              kind="buildings"
              cards={unitCards}
              cardWidth={236}
              cardHeight={138}
              reducedMotion={reducedMotion}
              testId="units-dealt-surface"
            />
          )}
        </section>
      )}
    </div>
  );
};
