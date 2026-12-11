import React, { useMemo, useState } from 'react';
import {
  deletePropertyCascade,
  deleteUnitCascade,
  getTenantBakiPaisa,
} from '../core/accounting';
import { formatTaka } from '../core/format';
import { COPY } from '../core/i18n';
import type { AppLanguage, NibashDatabase, Property, Unit } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { CardDeskSurface, type DeskCardDescriptor } from './PhysicalCard';
import { Plus, Trash2 } from 'lucide-react';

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
  const [confirmDeleteBuildingId, setConfirmDeleteBuildingId] = useState<string | null>(null);
  const [confirmDeleteUnitId, setConfirmDeleteUnitId] = useState<string | null>(null);

  const selectedProperty = activeBuildings.find((p) => p.id === selectedPropId) ?? activeBuildings[0] ?? null;

  const buildingColorPool = ['card-block-amber', 'card-block-teal', 'card-block-indigo', 'card-block-emerald'];

  const buildingCards: DeskCardDescriptor[] = activeBuildings.map((prop, idx) => {
    const units = db.units.filter((u) => u.propertyId === prop.id && u.status !== 'archived');
    const occupiedCount = units.filter((u) => u.status === 'occupied').length;
    const isCurrent = selectedProperty?.id === prop.id;
    const paletteCls = buildingColorPool[idx % buildingColorPool.length];

    return {
      id: prop.id,
      ariaLabel: `${prop.name} ${prop.area}`,
      render: ({ isDragging }) => (
        <div
          className={`w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-5 transition-all ${paletteCls} card-deck-stack ${
            isDragging || isCurrent ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <p className="text-xs font-medium text-[#464E4B]">{prop.area}</p>
          <h3 className="text-xl font-bold text-[#252A28] mt-1">{prop.name}</h3>
          <p className="text-sm text-[#234C46] font-semibold mt-3 tabular-nums">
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
    const unitPalette = !tenant
      ? 'card-block-amber'
      : bakiPaisa > 0
        ? 'card-block-coral'
        : 'card-block-emerald';

    return {
      id: unit.id,
      ariaLabel: `${unit.unitCode} ${tenant ? firstName : t.hints.vacant}`,
      render: ({ isDragging }) => (
        <div
          className={`relative w-full h-full flex flex-col items-center justify-center text-center rounded-2xl p-4 transition-all ${unitPalette} ${
            isDragging ? 'ring-2 ring-[#234C46] shadow-2xl' : ''
          }`}
        >
          <button
            type="button"
            data-nested-action="true"
            data-testid={`delete-unit-btn-${unit.id}`}
            aria-label={lang === 'bn' ? `${unit.unitCode} ইউনিট মুছুন` : `Delete ${unit.unitCode}`}
            onClick={(e) => {
              e.stopPropagation();
              setConfirmDeleteUnitId(unit.id);
            }}
            className="absolute top-2.5 right-2.5 w-7 h-7 rounded-lg bg-[#FAF4E6]/85 border border-[#6A2617]/25 text-[#6A2617] hover:bg-[#FCE3DB] flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center justify-center gap-2">
            <span className="text-lg font-bold text-[#234C46]">{unit.unitCode}</span>
            <span aria-hidden="true" className="text-[#525B57]">·</span>
            <span className="text-xs text-[#464E4B]">{unit.floorLabel}</span>
          </div>
          <p className="text-base font-semibold text-[#252A28] mt-1.5">
            {tenant ? firstName : t.hints.vacant}
          </p>
          <p className="text-sm font-bold text-[#252A28] tabular-nums mt-1.5">
            {tenant
              ? bakiPaisa > 0
                ? `${t.moneyWords.baki} ${formatTaka(bakiPaisa)}`
                : t.moneyWords.jomaHoyeche
              : lang === 'bn'
                ? 'ভাড়া দেওয়ার জন্য প্রস্তুত'
                : 'Ready to lease'}
          </p>
        </div>
      ),
    };
  });

  return (
    <div className="space-y-8" data-testid="buildings-desk">
      <div className="desk-header-plaque rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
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
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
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
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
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
        <div className="desk-mat-25d rounded-3xl p-4">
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
        </div>
      )}

      {/* Dealt Unit Deck from Selected Building */}
      {selectedProperty && (
        <section className="space-y-4 pt-2">
          <div className="desk-header-plaque rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xl font-bold text-[#252A28]">
                {selectedProperty.name} — {lang === 'bn' ? 'ইউনিট সমূহ' : 'Units'}
              </h3>
              <p className="text-sm text-[#464E4B]">{selectedProperty.area}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setShowAddUnit((v) => !v)}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#234C46] text-[#234C46] text-sm font-semibold bg-[#FAF4E6] hover:bg-[#EFE6D2] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.actions.addUnit}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteBuildingId(null);
                  setArchiveTargetId(
                    archiveTargetId === selectedProperty.id ? null : selectedProperty.id,
                  );
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF4E6]/80 border border-[#252A28]/25 text-sm font-medium text-[#252A28] hover:bg-[#FAF4E6] cursor-pointer"
              >
                {t.actions.archiveDropZone}
              </button>
              <button
                type="button"
                data-testid="delete-building-btn"
                onClick={() => {
                  setArchiveTargetId(null);
                  setConfirmDeleteBuildingId(
                    confirmDeleteBuildingId === selectedProperty.id ? null : selectedProperty.id,
                  );
                }}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-sm font-semibold text-[#6A2617] hover:bg-[#F5C5B6] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{lang === 'bn' ? 'বাড়ি মুছুন' : 'Delete Building'}</span>
              </button>
            </div>
          </div>

          {confirmDeleteBuildingId === selectedProperty.id && (
            <div
              data-testid="confirm-delete-building-box"
              className="card-block-coral rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <p className="text-base font-bold text-[#4C190E]">
                  {lang === 'bn'
                    ? `আপনি কি নিশ্চিতভাবে "${selectedProperty.name}" বাড়ি ও এর সব ইউনিট/বাকি হিসাব মুছে ফেলবেন?`
                    : `Permanently delete "${selectedProperty.name}" and its units/charges?`}
                </p>
                <p className="text-xs text-[#6A2617] mt-0.5">
                  {lang === 'bn'
                    ? 'বাড়ি বিক্রি বা বাদ দিয়ে দিলে এটি স্থায়ীভাবে তালিকা ও সামারি থেকে মুছে যাবে।'
                    : 'This removes the building and its unit charges from summary totals.'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  data-testid="confirm-delete-building-yes"
                  onClick={async () => {
                    await onUpdateDb(deletePropertyCascade(db, selectedProperty.id));
                    setConfirmDeleteBuildingId(null);
                    setSelectedPropId(null);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6A2617] text-white text-sm font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'হ্যাঁ, বাড়ি মুছুন' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteBuildingId(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#252A28]/20 text-sm font-semibold cursor-pointer"
                >
                  {t.actions.cancel}
                </button>
              </div>
            </div>
          )}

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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  {lang === 'bn' ? 'ধরন' : 'Type'}
                </label>
                <select
                  value={uType}
                  onChange={(e) => setUType(e.target.value as Unit['unitType'])}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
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

          {confirmDeleteUnitId && (
            <div className="card-block-coral rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold text-[#4C190E]">
                {lang === 'bn'
                  ? `ইউনিট "${db.units.find((u) => u.id === confirmDeleteUnitId)?.unitCode ?? ''}" এবং এর ভাড়া/বাকি মুছে ফেলবেন?`
                  : 'Delete this unit and its leases/charges?'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onUpdateDb(deleteUnitCascade(db, confirmDeleteUnitId));
                    setConfirmDeleteUnitId(null);
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#6A2617] text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'হ্যাঁ, ইউনিট মুছুন' : 'Delete Unit'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteUnitId(null)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] text-xs font-semibold cursor-pointer"
                >
                  {t.actions.cancel}
                </button>
              </div>
            </div>
          )}

          {dealtUnits.length === 0 ? (
            <div className="card-physical rounded-2xl p-6 text-[#525B57]">{t.empty.units}</div>
          ) : (
            <div className="desk-mat-25d rounded-3xl p-4">
              <CardDeskSurface
                kind="buildings"
                cards={unitCards}
                cardWidth={236}
                cardHeight={138}
                reducedMotion={reducedMotion}
                onCardSelect={(unitId) => {
                  const lease = db.leases.find((l) => l.unitId === unitId && l.status === 'active');
                  if (lease) onOpenTenant(lease.tenantId);
                }}
                testId="units-dealt-surface"
              />
            </div>
          )}
        </section>
      )}
    </div>
  );
};
