import React, { useMemo, useState } from 'react';
import { Gauge, Plus, Receipt, Trash2, Zap } from 'lucide-react';
import { currentYearMonthDhaka, formatDateBn, formatTaka, parseTakaInputToPaisa, todayIsoDhaka } from '../core/format';
import { METHOD_LABELS } from '../core/i18n';
import type {
  AppLanguage,
  NibashDatabase,
  PaymentMethod,
  UtilityAllocationMethod,
  UtilityType,
} from '../core/types';
import {
  calculateUtilityAllocationsPreview,
  createUtilityBillAndAllocations,
  createUtilityMeter,
  getUtilityLabelBn,
  toggleUtilityMeter,
  voidUtilityBill,
  type UtilitySplitTargetInput,
} from '../core/utilities';

interface UtilitiesDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
}

const UTILITY_TYPE_LABELS: Record<AppLanguage, Record<UtilityType, string>> = {
  bn: {
    electricity: 'বিদ্যুৎ',
    gas: 'গ্যাস',
    water: 'পানি',
    internet: 'ইন্টারনেট',
    service: 'সার্ভিস চার্জ',
    custom: 'অন্যান্য',
  },
  en: {
    electricity: 'Electricity',
    gas: 'Gas',
    water: 'Water',
    internet: 'Internet',
    service: 'Service Charge',
    custom: 'Custom',
  },
};

const METHOD_SPLIT_LABELS: Record<AppLanguage, Record<UtilityAllocationMethod, string>> = {
  bn: {
    equal_split: 'সমান ভাগ (সকল নির্বাচিত ইউনিট)',
    metered: 'একক মিটার / রিডিং অনুযায়ী',
    fixed_per_unit: 'ইউনিট প্রতি নির্দিষ্ট টাকা',
    manual: 'নিজের হাতে ভাগ (ম্যানুয়াল)',
    included_in_rent: 'ভাড়ার সাথে অন্তর্ভুক্ত (আলাদা পাওনা নয়)',
  },
  en: {
    equal_split: 'Equal Split Across Selected Units',
    metered: 'Metered Single Unit',
    fixed_per_unit: 'Fixed Per Unit',
    manual: 'Manual Split',
    included_in_rent: 'Included in Rent (No Extra Charge)',
  },
};

export const UtilitiesDesk: React.FC<UtilitiesDeskProps> = ({ db, lang, onUpdateDb }) => {
  const isBn = lang === 'bn';
  const activeProps = useMemo(() => db.properties.filter((p) => p.status !== 'archived'), [db.properties]);
  const [selectedPropId, setSelectedPropId] = useState(activeProps[0]?.id ?? '');

  // New Meter Form
  const [showAddMeter, setShowAddMeter] = useState(false);
  const [meterUnitId, setMeterUnitId] = useState('');
  const [meterType, setMeterType] = useState<UtilityType>('electricity');
  const [meterIdInput, setMeterIdInput] = useState('');
  const [meterUnitMeasure, setMeterUnitMeasure] = useState('kWh');
  const [meterMethod, setMeterMethod] = useState<UtilityAllocationMethod>('metered');
  const [meterRateInput, setMeterRateInput] = useState('');

  // New Utility Bill Form
  const [showAddBill, setShowAddBill] = useState(false);
  const [billType, setBillType] = useState<UtilityType>('water');
  const [customLabel, setCustomLabel] = useState('');
  const [billMeterId, setBillMeterId] = useState('');
  const [allocMethod, setAllocMethod] = useState<UtilityAllocationMethod>('equal_split');
  const [prevReading, setPrevReading] = useState('');
  const [currReading, setCurrReading] = useState('');
  const [ratePerUnitStr, setRatePerUnitStr] = useState('');
  const [fixedChargeStr, setFixedChargeStr] = useState('');
  const [totalAmountStr, setTotalAmountStr] = useState('');
  const [fixedPerUnitStr, setFixedPerUnitStr] = useState('');
  const [dueDate, setDueDate] = useState(todayIsoDhaka());
  const [paidByOwner, setPaidByOwner] = useState(true);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [notes, setNotes] = useState('');
  const [manualSplits, setManualSplits] = useState<Record<string, string>>({});
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [billError, setBillError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const propUnits = useMemo(
    () => db.units.filter((u) => u.propertyId === selectedPropId && u.status !== 'archived'),
    [db.units, selectedPropId],
  );

  const propMeters = useMemo(
    () => db.utilityMeters.filter((m) => m.propertyId === selectedPropId),
    [db.utilityMeters, selectedPropId],
  );

  const propBills = useMemo(
    () =>
      db.utilityBills.filter((b) => !selectedPropId || b.propertyId === selectedPropId),
    [db.utilityBills, selectedPropId],
  );

  const effectiveTargetUnits = useMemo(() => {
    if (selectedUnitIds.length > 0) {
      return propUnits.filter((u) => selectedUnitIds.includes(u.id));
    }
    const occupied = propUnits.filter((u) =>
      db.leases.some((l) => l.unitId === u.id && l.status === 'active'),
    );
    return occupied.length > 0 ? occupied : propUnits;
  }, [db.leases, propUnits, selectedUnitIds]);

  const targetsForCalc: UtilitySplitTargetInput[] = useMemo(() => {
    return effectiveTargetUnits.map((u) => {
      const lease = db.leases.find((l) => l.unitId === u.id && l.status === 'active');
      const manualPaisa = parseTakaInputToPaisa(manualSplits[u.id] ?? '') ?? 0;
      return {
        unitId: u.id,
        tenantId: lease?.tenantId,
        manualAmountPaisa: manualPaisa,
      };
    });
  }, [db.leases, effectiveTargetUnits, manualSplits]);

  const computedTotalPaisa = useMemo(() => {
    const manualTotal = parseTakaInputToPaisa(totalAmountStr);
    if (manualTotal && manualTotal > 0) return manualTotal;
    const prev = Number.parseFloat(prevReading);
    const curr = Number.parseFloat(currReading);
    const rate = parseTakaInputToPaisa(ratePerUnitStr) ?? 0;
    const fixed = parseTakaInputToPaisa(fixedChargeStr) ?? 0;
    if (!Number.isNaN(prev) && !Number.isNaN(curr) && curr >= prev && rate > 0) {
      return Math.round((curr - prev) * rate) + fixed;
    }
    return 0;
  }, [currReading, fixedChargeStr, prevReading, ratePerUnitStr, totalAmountStr]);

  const allocationPreview = useMemo(() => {
    if (computedTotalPaisa <= 0 || targetsForCalc.length === 0) {
      return { items: [], error: null as string | null };
    }
    try {
      const fixedPerUnitPaisa = parseTakaInputToPaisa(fixedPerUnitStr) ?? undefined;
      const items = calculateUtilityAllocationsPreview({
        allocationMethod: allocMethod,
        totalAmountPaisa: computedTotalPaisa,
        fixedPerUnitPaisa,
        targets: targetsForCalc,
      });
      return { items, error: null as string | null };
    } catch (err) {
      return {
        items: [],
        error: err instanceof Error ? err.message : 'বণ্টন হিসাব করা যায়নি',
      };
    }
  }, [allocMethod, computedTotalPaisa, fixedPerUnitStr, targetsForCalc]);

  const toggleUnitSelection = (unitId: string) => {
    setSelectedUnitIds((prev) =>
      prev.includes(unitId) ? prev.filter((x) => x !== unitId) : [...prev, unitId],
    );
  };

  return (
    <div className="space-y-6" data-testid="utilities-desk">
      <div className="desk-header-plaque rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="title-plaque-25d px-4 py-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#1A2220]">
            {isBn ? 'ইউটিলিটি মিটার ও বিল বণ্টন' : 'Utilities, Meters & Bills'}
          </h2>
          <p className="text-xs text-[#464E4B]">
            {isBn
              ? 'বিদ্যুৎ, গ্যাস, পানি ও সার্ভিস বিল মিটার বা ফ্ল্যাট অনুযায়ী ভাগ করুন।'
              : 'Track meters, utility bills, owner expenses, and exact unit splits.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeProps.length > 0 && (
            <select
              aria-label={isBn ? 'বাড়ি নির্বাচন' : 'Select property'}
              value={selectedPropId}
              onChange={(e) => {
                setSelectedPropId(e.target.value);
                setSelectedUnitIds([]);
              }}
              className="min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-sm font-semibold"
            >
              {activeProps.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowAddMeter((v) => !v)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/35 text-xs sm:text-sm font-bold text-[#234C46] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Gauge className="w-4 h-4" />
            <span>{isBn ? 'নতুন মিটার' : 'Add Meter'}</span>
          </button>
          <button
            type="button"
            data-testid="toggle-add-utility-bill-btn"
            onClick={() => setShowAddBill((v) => !v)}
            className="min-h-[42px] px-4 rounded-xl bg-[#234C46] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>{isBn ? 'নতুন বিল লিখুন' : 'Record Utility Bill'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="card-block-emerald rounded-2xl px-4 py-3 text-sm font-bold text-[#144732]">
          {statusMsg}
        </div>
      )}

      {/* Add Meter Form */}
      {showAddMeter && selectedPropId && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!meterIdInput.trim()) return;
            const ratePaisa = parseTakaInputToPaisa(meterRateInput) ?? 0;
            const res = createUtilityMeter(db, {
              propertyId: selectedPropId,
              unitId: meterUnitId || undefined,
              utilityType: meterType,
              meterIdentifier: meterIdInput,
              unitOfMeasure: meterUnitMeasure,
              allocationMethod: meterMethod,
              ratePaisaPerUnit: ratePaisa,
            });
            await onUpdateDb(res.db);
            setMeterIdInput('');
            setMeterRateInput('');
            setShowAddMeter(false);
            setStatusMsg(isBn ? 'নতুন ইউটিলিটি মিটার যুক্ত হয়েছে।' : 'Utility meter added.');
          }}
          className="card-block-teal rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-bold mb-1">
              {isBn ? 'ইউটিলিটির ধরন' : 'Utility Type'}
            </label>
            <select
              value={meterType}
              onChange={(e) => setMeterType(e.target.value as UtilityType)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              {Object.entries(UTILITY_TYPE_LABELS[lang]).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">
              {isBn ? 'মিটার নম্বর / নাম *' : 'Meter Identifier *'}
            </label>
            <input
              type="text"
              required
              value={meterIdInput}
              onChange={(e) => setMeterIdInput(e.target.value)}
              placeholder="DESCO-2A-104"
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">
              {isBn ? 'ইউনিট (ঐচ্ছিক, কমন হলে খালি)' : 'Unit (blank = shared)'}
            </label>
            <select
              value={meterUnitId}
              onChange={(e) => setMeterUnitId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              <option value="">{isBn ? 'কমন / সম্পূর্ণ বাড়ি' : 'Shared / Whole Property'}</option>
              {propUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.unitCode} ({u.floorLabel})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">
              {isBn ? 'বণ্টন পদ্ধতি' : 'Allocation Method'}
            </label>
            <select
              value={meterMethod}
              onChange={(e) => setMeterMethod(e.target.value as UtilityAllocationMethod)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              {Object.entries(METHOD_SPLIT_LABELS[lang]).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">
              {isBn ? 'প্রতি ইউনিট রেট (৳) ও একক' : 'Rate (৳) / Unit'}
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                value={meterRateInput}
                onChange={(e) => setMeterRateInput(e.target.value)}
                placeholder="8.50"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
              <input
                type="text"
                value={meterUnitMeasure}
                onChange={(e) => setMeterUnitMeasure(e.target.value)}
                placeholder="kWh"
                className="w-20 min-h-[42px] px-2 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              />
            </div>
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[#234C46] text-white font-bold cursor-pointer"
          >
            {isBn ? 'মিটার সংরক্ষণ করুন' : 'Save Meter'}
          </button>
        </form>
      )}

      {/* Add Utility Bill Form + Live Allocation Preview */}
      {showAddBill && selectedPropId && (
        <form
          data-testid="add-utility-bill-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBillError(null);
            try {
              if (computedTotalPaisa <= 0) {
                throw new Error(isBn ? 'মোট বিলের টাকা সঠিকভাবে লিখুন' : 'Enter a valid bill amount');
              }
              const ym = currentYearMonthDhaka();
              const periodStart = `${ym}-01`;
              const today = todayIsoDhaka();
              const res = createUtilityBillAndAllocations(db, {
                propertyId: selectedPropId,
                meterId: billMeterId || undefined,
                utilityType: billType,
                customLabel: billType === 'custom' ? customLabel : undefined,
                periodStart,
                periodEnd: today,
                previousReading: prevReading ? Number.parseFloat(prevReading) : undefined,
                currentReading: currReading ? Number.parseFloat(currReading) : undefined,
                ratePaisaPerUnit: parseTakaInputToPaisa(ratePerUnitStr) ?? undefined,
                fixedChargePaisa: parseTakaInputToPaisa(fixedChargeStr) ?? 0,
                totalAmountPaisa: computedTotalPaisa,
                dueDate,
                paidByOwner,
                paymentMethod: payMethod,
                allocationMethod: allocMethod,
                targets: targetsForCalc,
                fixedPerUnitPaisa: parseTakaInputToPaisa(fixedPerUnitStr) ?? undefined,
                notes,
              });
              await onUpdateDb(res.db);
              setTotalAmountStr('');
              setPrevReading('');
              setCurrReading('');
              setNotes('');
              setShowAddBill(false);
              setStatusMsg(
                isBn
                  ? `বিল সংরক্ষিত হয়েছে (${res.createdChargesCount}টি ইউনিটে পাওনা যুক্ত)।`
                  : `Utility bill recorded (${res.createdChargesCount} tenant charges created).`,
              );
            } catch (err) {
              setBillError(err instanceof Error ? err.message : 'বিল সেভ করা যায়নি');
            }
          }}
          className="card-block-amber rounded-2xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-bold mb-1">
                {isBn ? 'বিলের ধরন' : 'Utility Type'}
              </label>
              <select
                value={billType}
                onChange={(e) => setBillType(e.target.value as UtilityType)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              >
                {Object.entries(UTILITY_TYPE_LABELS[lang]).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            {billType === 'custom' && (
              <div>
                <label className="block text-xs font-bold mb-1">
                  {isBn ? 'কাস্টম বিলের নাম' : 'Custom Name'}
                </label>
                <input
                  type="text"
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder={isBn ? 'যেমন: জেনারেটর বিল' : 'Generator bill'}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">
                {isBn ? 'মিটার (ঐচ্ছিক)' : 'Meter (Optional)'}
              </label>
              <select
                value={billMeterId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBillMeterId(id);
                  const found = propMeters.find((m) => m.id === id);
                  if (found) {
                    setBillType(found.utilityType);
                    setAllocMethod(found.allocationMethod);
                    if (found.unitId) setSelectedUnitIds([found.unitId]);
                    if (found.ratePaisaPerUnit > 0) {
                      setRatePerUnitStr(String(found.ratePaisaPerUnit / 100));
                    }
                  }
                }}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              >
                <option value="">{isBn ? 'সরাসরি বিল' : 'No meter'}</option>
                {propMeters.filter((m) => m.active).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.meterIdentifier}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                {isBn ? 'বণ্টন পদ্ধতি' : 'Allocation Method'}
              </label>
              <select
                value={allocMethod}
                onChange={(e) => setAllocMethod(e.target.value as UtilityAllocationMethod)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              >
                {Object.entries(METHOD_SPLIT_LABELS[lang]).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                {isBn ? 'মোট বিল (৳)' : 'Total Amount (৳)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={totalAmountStr}
                onChange={(e) => setTotalAmountStr(e.target.value)}
                placeholder={computedTotalPaisa > 0 ? String(computedTotalPaisa / 100) : '3000'}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                {isBn ? 'শেষ তারিখ' : 'Due Date'}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              />
            </div>
          </div>

          {/* Optional Meter Reading Inputs */}
          {allocMethod === 'metered' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF4E6]/70 rounded-xl p-3">
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isBn ? 'পূর্বের রিডিং' : 'Previous Reading'}
                </label>
                <input
                  type="number"
                  value={prevReading}
                  onChange={(e) => setPrevReading(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#234C46]/25 bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isBn ? 'বর্তমান রিডিং' : 'Current Reading'}
                </label>
                <input
                  type="number"
                  value={currReading}
                  onChange={(e) => setCurrReading(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#234C46]/25 bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isBn ? 'প্রতি ইউনিট (৳)' : 'Rate (৳)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={ratePerUnitStr}
                  onChange={(e) => setRatePerUnitStr(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#234C46]/25 bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1">
                  {isBn ? 'ডিমান্ড / ফিক্সড চার্জ (৳)' : 'Fixed Charge (৳)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={fixedChargeStr}
                  onChange={(e) => setFixedChargeStr(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#234C46]/25 bg-white tabular-nums"
                />
              </div>
            </div>
          )}

          {allocMethod === 'fixed_per_unit' && (
            <div className="max-w-xs">
              <label className="block text-xs font-bold mb-1">
                {isBn ? 'প্রতি ইউনিটে ধার্য (৳)' : 'Fixed Per Unit (৳)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={fixedPerUnitStr}
                onChange={(e) => setFixedPerUnitStr(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
              />
            </div>
          )}

          {/* Unit Picker */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#2E2005]">
              {isBn ? 'কোন কোন ইউনিটে ভাগ হবে (না বাছলে ভাড়া থাকা সব ইউনিট):' : 'Target Units:'}
            </p>
            <div className="flex flex-wrap gap-2">
              {propUnits.map((u) => {
                const active = effectiveTargetUnits.some((eu) => eu.id === u.id);
                const lease = db.leases.find((l) => l.unitId === u.id && l.status === 'active');
                const tenant = lease ? db.tenants.find((t) => t.id === lease.tenantId) : undefined;
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUnitSelection(u.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-semibold border cursor-pointer ${
                      active
                        ? 'bg-[#234C46] text-white border-[#234C46]'
                        : 'bg-[#FAF4E6] text-[#252A28] border-[#234C46]/25'
                    }`}
                  >
                    {u.unitCode} {tenant ? `· ${tenant.fullName.split(' ')[0]}` : `(${isBn ? 'খালি' : 'Vacant'})`}
                  </button>
                );
              })}
            </div>
          </div>

          {allocMethod === 'manual' && effectiveTargetUnits.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {effectiveTargetUnits.map((u) => (
                <div key={u.id}>
                  <label className="block text-[11px] font-bold mb-1">{u.unitCode} (৳)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={manualSplits[u.id] ?? ''}
                    onChange={(e) =>
                      setManualSplits((prev) => ({ ...prev, [u.id]: e.target.value }))
                    }
                    className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Live Allocation Preview */}
          {allocationPreview.items.length > 0 && (
            <div className="rounded-xl bg-[#FAF4E6] border border-[#234C46]/20 p-3 space-y-1.5">
              <p className="text-xs font-bold text-[#234C46]">
                {isBn ? 'লাইভ বণ্টন হিসাব:' : 'Live Split Preview:'} {formatTaka(computedTotalPaisa)}
              </p>
              <div className="flex flex-wrap gap-2">
                {allocationPreview.items.map((item) => {
                  const unit = propUnits.find((u) => u.id === item.unitId);
                  const ten = item.tenantId ? db.tenants.find((t) => t.id === item.tenantId) : undefined;
                  return (
                    <span
                      key={item.unitId}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#234C46]/15 text-xs font-semibold tabular-nums"
                    >
                      {unit?.unitCode}: {formatTaka(item.allocatedAmountPaisa)}
                      {ten ? ` (${ten.fullName.split(' ')[0]})` : ''}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
          {allocationPreview.error && (
            <p className="text-xs font-semibold text-[#6A2617]">{allocationPreview.error}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#2E2005] cursor-pointer">
              <input
                type="checkbox"
                checked={paidByOwner}
                onChange={(e) => setPaidByOwner(e.target.checked)}
                className="w-4 h-4 accent-[#234C46]"
              />
              <span>
                {isBn
                  ? 'মালিক পরিশোধ করেছেন (বাড়ির খরচ কার্ডেও লেখা হবে)'
                  : 'Paid by Owner (records property Expense)'}
              </span>
            </label>

            {paidByOwner && (
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="min-h-[38px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xs font-semibold"
              >
                {Object.entries(METHOD_LABELS[lang]).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap gap-3 items-center">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isBn ? 'বিবরণ / নোট (ঐচ্ছিক)' : 'Notes (optional)'}
              className="flex-1 min-w-[200px] min-h-[42px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            />
            <button
              type="submit"
              data-testid="save-utility-bill-btn"
              className="min-h-[44px] px-5 rounded-xl bg-[#234C46] text-white font-bold cursor-pointer"
            >
              {isBn ? 'বিল ও বণ্টন সংরক্ষণ করুন' : 'Save Utility Bill'}
            </button>
          </div>
          {billError && (
            <p role="alert" className="text-sm font-semibold text-[#6A2617]">
              {billError}
            </p>
          )}
        </form>
      )}

      {/* Active Meters */}
      {propMeters.length > 0 && (
        <section className="glass-plate-ios p-4 sm:p-5 space-y-3">
          <h3 className="text-base font-bold text-[#1A2220] flex items-center gap-2">
            <Zap className="w-4 h-4 text-[#234C46]" />
            <span>{isBn ? 'সংযুক্ত মিটারসমূহ' : 'Configured Meters'}</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {propMeters.map((m) => {
              const unit = m.unitId ? db.units.find((u) => u.id === m.unitId) : undefined;
              return (
                <div
                  key={m.id}
                  className="card-block-teal rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#31504A]">
                      {UTILITY_TYPE_LABELS[lang][m.utilityType]} · {unit ? unit.unitCode : isBn ? 'কমন' : 'Shared'}
                    </p>
                    <p className="text-base font-bold text-[#153833] truncate">{m.meterIdentifier}</p>
                    {m.ratePaisaPerUnit > 0 && (
                      <p className="text-xs text-[#2D4A45] tabular-nums">
                        {formatTaka(m.ratePaisaPerUnit)} / {m.unitOfMeasure}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateDb(toggleUtilityMeter(db, m.id))}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer ${
                      m.active
                        ? 'bg-[#234C46] text-white'
                        : 'bg-[#FAF4E6] text-[#525B57] border border-[#234C46]/20'
                    }`}
                  >
                    {m.active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'বন্ধ' : 'Paused'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Recorded Bills */}
      <section className="glass-plate-ios p-4 sm:p-5 space-y-3">
        <h3 className="text-base font-bold text-[#1A2220] flex items-center gap-2">
          <Receipt className="w-4 h-4 text-[#234C46]" />
          <span>{isBn ? 'ইউটিলিটি বিলের তালিকা' : 'Utility Bills Ledger'}</span>
        </h3>
        {propBills.length === 0 ? (
          <div className="card-block-amber rounded-2xl p-5 text-center text-sm font-medium text-[#5C410C]">
            {isBn ? 'এখনও কোনো ইউটিলিটি বিল লেখা হয়নি।' : 'No utility bills recorded yet.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {propBills.map((bill) => {
              const allocs = db.utilityAllocations.filter((a) => a.utilityBillId === bill.id);
              const isVoid = bill.status === 'void';
              return (
                <div
                  key={bill.id}
                  className={`${isVoid ? 'card-block-coral opacity-70' : 'card-physical'} rounded-2xl p-4 space-y-2.5`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#525B57]">
                        {formatDateBn(bill.dueDate, lang)} ·{' '}
                        {isVoid
                          ? isBn
                            ? 'বাতিল (Void)'
                            : 'Void'
                          : bill.paidByOwner
                            ? isBn
                              ? 'মালিক পরিশোধিত'
                              : 'Paid by owner'
                            : isBn
                              ? 'বিল জারি'
                              : 'Billed'}
                      </p>
                      <h4 className="text-base font-bold text-[#252A28]">
                        {getUtilityLabelBn(bill.utilityType, bill.customLabel)}
                      </h4>
                    </div>
                    <p className="text-xl font-bold text-[#234C46] tabular-nums">
                      {formatTaka(bill.totalAmountPaisa)}
                    </p>
                  </div>

                  {allocs.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {allocs.map((a) => {
                        const unit = db.units.find((u) => u.id === a.unitId);
                        return (
                          <span
                            key={a.id}
                            className="px-2 py-0.5 rounded-lg bg-[#FAF4E6] border border-[#234C46]/15 text-[11px] font-semibold tabular-nums"
                          >
                            {unit?.unitCode ?? 'Unit'}: {formatTaka(a.allocatedAmountPaisa)}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {!isVoid && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={async () => {
                          setBillError(null);
                          try {
                            await onUpdateDb(voidUtilityBill(db, bill.id));
                            setStatusMsg(isBn ? 'বিল ও অপরিশোধিত পাওনা বাতিল হয়েছে।' : 'Bill voided.');
                          } catch (err) {
                            setBillError(err instanceof Error ? err.message : 'বাতিল করা যায়নি');
                          }
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/25 text-xs font-bold text-[#6A2617] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isBn ? 'বাতিল (Void)' : 'Void Bill'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
