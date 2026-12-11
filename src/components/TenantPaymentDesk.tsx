import React, { useMemo, useState } from 'react';
import {
  applyAdvanceToCharge,
  deleteChargeCascade,
  deleteTenantCascade,
  getChargePaidPaisa,
  getChargeRemainingPaisa,
  getTenantAdvancePaisa,
  getTenantBakiPaisa,
  getTenantDepositPaisa,
  recordChargePayment,
  recordSecurityDeposit,
  reversePayment,
} from '../core/accounting';
import { decryptBytesWithKey } from '../core/crypto';
import {
  formatDateBn,
  formatDueDay,
  formatMonthPeriod,
  formatTaka,
  parseTakaInputToPaisa,
  todayIsoDhaka,
} from '../core/format';
import { COPY, METHOD_LABELS } from '../core/i18n';
import {
  exportStatementPdf,
  exportStatementPng,
  type StatementCardData,
  type StatementLine,
} from '../core/statementExport';
import { getDeviceKeyBytes } from '../core/storage';
import type { AppLanguage, Charge, NibashDatabase, PaymentMethod, Tenant } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { ArrowLeft, Eye, EyeOff, FileDown, ImageDown, RotateCw, Trash2 } from 'lucide-react';

interface TenantPaymentDeskProps {
  db: NibashDatabase;
  tenant: Tenant;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
  onBack: () => void;
  onAddOpeningArrears: (tenantId: string, amountPaisa: number, label: string) => Promise<void>;
}

const CHARGE_PALETTES = [
  'card-block-amber',
  'card-block-coral',
  'card-block-teal',
  'card-block-indigo',
  'card-block-plum',
] as const;

export const TenantPaymentDesk: React.FC<TenantPaymentDeskProps> = ({
  db,
  tenant,
  lang,
  reducedMotion,
  onUpdateDb,
  onBack,
  onAddOpeningArrears,
}) => {
  const t = COPY[lang];
  const [flipped, setFlipped] = useState(false);
  const [showNid, setShowNid] = useState(false);
  const [revealedNid, setRevealedNid] = useState<string | null>(null);

  const lease = useMemo(
    () =>
      db.leases.find((l) => l.tenantId === tenant.id && l.status === 'active') ??
      db.leases.find((l) => l.tenantId === tenant.id),
    [db.leases, tenant.id],
  );
  const unit = useMemo(
    () => (lease ? db.units.find((u) => u.id === lease.unitId) : undefined),
    [db.units, lease],
  );
  const property = useMemo(
    () => (unit ? db.properties.find((p) => p.id === unit.propertyId) : undefined),
    [db.properties, unit],
  );

  const tenantCharges = useMemo(
    () =>
      db.charges
        .filter((c) => c.tenantId === tenant.id && c.status !== 'void')
        .sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1)),
    [db.charges, tenant.id],
  );

  const openCharges = useMemo(
    () => tenantCharges.filter((c) => getChargeRemainingPaisa(db, c.id) > 0),
    [db, tenantCharges],
  );

  const [selectedChargeId, setSelectedChargeId] = useState<string>(
    openCharges[0]?.id ?? tenantCharges[0]?.id ?? '',
  );
  const activeCharge: Charge | undefined =
    tenantCharges.find((c) => c.id === selectedChargeId) ?? openCharges[0] ?? tenantCharges[0];

  const defaultRemaining = activeCharge ? getChargeRemainingPaisa(db, activeCharge.id) : 0;
  const [jomaInput, setJomaInput] = useState<string>(
    defaultRemaining > 0 ? String(Math.floor(defaultRemaining / 100)) : '',
  );
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [lastReceiptMsg, setLastReceiptMsg] = useState<string | null>(null);

  // Security deposit drop state
  const [depositInput, setDepositInput] = useState('');
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>('cash');

  // Opening arrears card state
  const [showOpeningForm, setShowOpeningForm] = useState(false);
  const [openingAmountStr, setOpeningAmountStr] = useState('');
  const [openingNote, setOpeningNote] = useState('খাতার পুরনো বকেয়া');

  // Reversal & Delete state
  const [reversingPaymentId, setReversingPaymentId] = useState<string | null>(null);
  const [confirmDeleteTenant, setConfirmDeleteTenant] = useState(false);
  const [confirmDeleteChargeId, setConfirmDeleteChargeId] = useState<string | null>(null);

  const totalBakiPaisa = getTenantBakiPaisa(db, tenant.id);
  const advancePaisa = getTenantAdvancePaisa(db, tenant.id);
  const depositPaisa = getTenantDepositPaisa(db, tenant.id);

  const tenantPayments = useMemo(
    () => db.payments.filter((p) => p.tenantId === tenant.id),
    [db.payments, tenant.id],
  );

  const parsedJomaPaisa = parseTakaInputToPaisa(jomaInput);

  const chargePeriodLabel = activeCharge
    ? activeCharge.chargeType === 'opening_arrears'
      ? activeCharge.label || t.actions.addOpeningArrears
      : formatMonthPeriod(activeCharge.periodStart, lang)
    : '';

  const paymentSentence =
    activeCharge && parsedJomaPaisa && parsedJomaPaisa > 0
      ? lang === 'bn'
        ? `${formatTaka(parsedJomaPaisa)} ${chargePeriodLabel}-এর ভাড়ায় যাবে।`
        : `${formatTaka(parsedJomaPaisa)} will be applied to ${chargePeriodLabel}.`
      : lang === 'bn'
        ? 'টাকার পরিমাণ লিখুন, তারপর জমা কার্ডটি টেনে ঘরে রাখুন।'
        : 'Enter amount, then place the payment card in the zone.';

  const statementData: StatementCardData = useMemo(() => {
    const today = todayIsoDhaka();
    const lines: StatementLine[] = tenantCharges.slice(0, 6).map((c) => {
      const rem = getChargeRemainingPaisa(db, c.id);
      const paid = getChargePaidPaisa(db, c.id);
      const periodText =
        c.chargeType === 'opening_arrears'
          ? c.label || t.actions.addOpeningArrears
          : formatMonthPeriod(c.periodStart, lang);
      return {
        label: `${periodText} · ${rem === 0 ? t.moneyWords.jomaHoyeche : paid > 0 ? t.moneyWords.angshik : t.moneyWords.baki}`,
        amountPaisa: c.amountPaisa,
        kind: (rem === 0 ? 'paid' : 'charge') as 'paid' | 'charge',
      };
    });

    if (advancePaisa > 0) {
      lines.push({
        label: `${t.moneyWords.ogrim} (${lang === 'bn' ? 'অতিরিক্ত জমা' : 'Advance credit'})`,
        amountPaisa: advancePaisa,
        kind: 'advance',
      });
    }
    if (depositPaisa > 0) {
      lines.push({
        label: `${t.moneyWords.jamanot} (${lang === 'bn' ? 'পৃথক হিসাব' : 'Held separately'})`,
        amountPaisa: depositPaisa,
        kind: 'deposit',
      });
    }

    const closingSentence =
      totalBakiPaisa > 0
        ? lang === 'bn'
          ? `মোট বাকি রয়েছে ${formatTaka(totalBakiPaisa)}।`
          : `Total unpaid remaining: ${formatTaka(totalBakiPaisa)}.`
        : lang === 'bn'
          ? 'এই মুহূর্তে কোনো ভাড়া বাকি নেই — সব জমা হয়েছে।'
          : 'All current charges are paid.';

    return {
      lang,
      propertyOrLoanLabel: property
        ? `${property.name} · ${unit?.unitCode ?? ''}`
        : unit?.unitCode ?? '',
      personName: tenant.fullName,
      periodLabel: formatMonthPeriod(today.slice(0, 7), lang),
      generatedDateIso: today,
      lines,
      closingSentence,
      filePrefix: tenant.fullName,
    };
  }, [
    advancePaisa,
    db,
    depositPaisa,
    lang,
    property,
    t.actions.addOpeningArrears,
    t.moneyWords.angshik,
    t.moneyWords.baki,
    t.moneyWords.jamanot,
    t.moneyWords.jomaHoyeche,
    t.moneyWords.ogrim,
    tenant.fullName,
    tenantCharges,
    totalBakiPaisa,
    unit?.unitCode,
  ]);

  const handleToggleNid = async () => {
    if (showNid) {
      setShowNid(false);
      return;
    }
    if (tenant.nidEncrypted) {
      try {
        const plain = await decryptBytesWithKey(
          tenant.nidEncrypted.ivBase64,
          tenant.nidEncrypted.ciphertextBase64,
          getDeviceKeyBytes(),
        );
        setRevealedNid(new TextDecoder().decode(plain));
      } catch {
        setRevealedNid(tenant.nidMasked ?? '••••');
      }
    } else {
      setRevealedNid(tenant.nidMasked ?? (lang === 'bn' ? 'সংরক্ষিত নেই' : 'Not saved'));
    }
    setShowNid(true);
  };

  const heroStatusLabel =
    totalBakiPaisa > 0
      ? t.moneyWords.baki
      : advancePaisa > 0 && !lease
        ? t.moneyWords.ogrim
        : lease
          ? t.moneyWords.jomaHoyeche
          : lang === 'bn'
            ? 'ব্যক্তিগত হিসাব'
            : 'Personal';

  const heroAmountText =
    totalBakiPaisa > 0
      ? formatTaka(totalBakiPaisa)
      : advancePaisa > 0 && !lease
        ? formatTaka(advancePaisa)
        : formatTaka(lease?.monthlyRentPaisa ?? 0);

  return (
    <div className="space-y-6" data-testid="tenant-payment-desk">
      {/* Top Bar Back & Flip */}
      <div className="desk-header-plaque rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-[#252A28] font-medium hover:border-[#234C46] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.desks.tenants}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            data-testid="flip-statement-btn"
            className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
            <span>{flipped ? t.actions.flipToFront : t.actions.flipToStatement}</span>
          </button>

          <button
            type="button"
            data-testid="delete-tenant-detail-btn"
            onClick={() => setConfirmDeleteTenant((v) => !v)}
            className="min-h-[48px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#6A2617]/35 text-sm font-semibold text-[#6A2617] hover:bg-[#F5E1D9] transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>{lang === 'bn' ? 'মানুষ মুছুন' : 'Delete Person'}</span>
          </button>
        </div>
      </div>

      {confirmDeleteTenant && (
        <div
          role="dialog"
          aria-modal="true"
          className="card-block-coral rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <p className="text-base font-bold text-[#4C190E]">
              {lang === 'bn'
                ? `"${tenant.fullName}" ও তাঁর সব ভাড়া-পাওনা মুছে ফেলবেন?`
                : `Delete "${tenant.fullName}" and all their ledger records?`}
            </p>
            <p className="text-xs text-[#6A2617]">
              {lang === 'bn'
                ? 'কোনো ইউনিট থাকলে তা আবার খালি হিসেবে দেখাবে।'
                : 'Any occupied unit will be marked vacant again.'}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="confirm-delete-tenant-detail-yes"
              onClick={async () => {
                await onUpdateDb(deleteTenantCascade(db, tenant.id));
                onBack();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6A2617] text-white text-sm font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteTenant(false)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-sm font-medium text-[#252A28] cursor-pointer"
            >
              {t.actions.cancel}
            </button>
          </div>
        </div>
      )}

      {/* Flippable Tenant Card (Front = Profile & Summary; Back = Shareable Statement) */}
      <div className="perspective-1200">
        <div
          className={`relative transition-transform duration-500 preserve-3d ${
            flipped && !reducedMotion ? 'rotate-y-180' : ''
          }`}
        >
          {(!flipped || !reducedMotion) && (
            <div
              className={`card-block-teal rounded-3xl p-6 sm:p-8 backface-hidden ${
                flipped ? 'hidden' : 'block'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-[#31504A] font-medium">
                    {property && unit
                      ? `${property.name} · ${unit.unitCode} (${unit.floorLabel})`
                      : lang === 'bn'
                        ? 'ইউনিট ছাড়া যুক্ত মানুষ'
                        : 'Person without assigned unit'}
                    {lease ? ` · ${formatDueDay(lease.rentDueDay, lang)}` : ''}
                  </p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-[#153833] mt-1">
                    {tenant.fullName}
                  </h2>
                  <p className="text-base text-[#2D4A45] mt-1 tabular-nums">
                    {tenant.phone}
                    {tenant.occupation ? ` · ${tenant.occupation}` : ''}
                  </p>
                </div>

                <div className="text-center sm:text-right">
                  <p className="text-sm font-semibold text-[#234C46]">{heroStatusLabel}</p>
                  <p
                    className={`text-3xl font-bold tabular-nums mt-0.5 ${
                      totalBakiPaisa > 0 ? 'text-[#6A2617]' : 'text-[#144732]'
                    }`}
                    data-testid="tenant-total-baki"
                  >
                    {heroAmountText}
                  </p>
                </div>
              </div>

              {/* Separate Advance & Deposit Cards */}
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {advancePaisa > 0 && (
                  <div className="card-block-amber rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-[#5C410C]">{t.moneyWords.ogrim}</p>
                      <p className="text-xs text-[#6B4E15]">
                        {lang === 'bn'
                          ? 'প্রিপেইড অগ্রিম · পরবর্তী ভাড়ায় স্বয়ংক্রিয়ভাবে ব্যবহৃত হবে'
                          : 'Advance credit'}
                      </p>
                    </div>
                    <p className="text-xl font-bold text-[#2E2005] tabular-nums">
                      {formatTaka(advancePaisa)}
                    </p>
                  </div>
                )}

                <div className="card-block-indigo rounded-2xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[#223466]">{t.moneyWords.jamanot}</p>
                    <p className="text-xs text-[#2F4580]">
                      {lang === 'bn' ? 'আলাদা জামানত কার্ড · ভাড়া বা অগ্রিম নয়' : 'Separate security deposit'}
                    </p>
                  </div>
                  <p className="text-xl font-bold text-[#172347] tabular-nums" data-testid="tenant-total-deposit">
                    {formatTaka(depositPaisa)}
                  </p>
                </div>
              </div>

              {/* Explicit Masked NID Reveal (never on statement back) */}
              {(tenant.nidMasked || tenant.nidEncrypted) && (
                <div className="mt-5 pt-4 border-t border-[#234C46]/15 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm text-[#2D4A45]">
                    <span>NID: </span>
                    <span className="font-mono text-[#153833]">
                      {showNid ? revealedNid : tenant.nidMasked}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleNid}
                    className="min-h-[44px] inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-sm font-medium text-[#234C46] hover:border-[#234C46] cursor-pointer"
                  >
                    {showNid ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    <span>{showNid ? t.actions.hideNid : t.actions.revealNid}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Card Back: Calm Warm Parchment Statement Page (No NID, no internal IDs) */}
          {flipped && (
            <div
              data-testid="tenant-statement-back"
              className={`card-physical-lifted rounded-3xl p-6 sm:p-8 ${
                !reducedMotion ? 'rotate-y-180' : ''
              }`}
            >
              <div className="flex items-center justify-between border-b border-[#234C46]/15 pb-4">
                <div className="flex items-center gap-3">
                  <span className="text-xl font-bold text-[#234C46]">{t.appName}</span>
                  {/* Muted gold mark on card back ONLY */}
                  <span
                    aria-hidden="true"
                    className="inline-block w-3 h-3 rounded-full bg-[#B89A62]"
                  />
                </div>
                <span className="text-sm text-[#525B57]">
                  {formatDateBn(todayIsoDhaka(), lang)}
                </span>
              </div>

              <div className="mt-5">
                <p className="text-sm text-[#525B57]">{statementData.propertyOrLoanLabel}</p>
                <h3 className="text-2xl font-bold text-[#252A28] mt-0.5">
                  {statementData.personName}
                </h3>
                <p className="text-sm font-semibold text-[#234C46] mt-1">
                  {statementData.periodLabel}
                </p>
              </div>

              <div className="mt-5 divide-y divide-[#252A28]/10">
                {statementData.lines.map((line, idx) => (
                  <div key={idx} className="py-3 flex items-center justify-between gap-4">
                    <span className="text-base text-[#252A28]">{line.label}</span>
                    <span className="text-lg font-bold text-[#252A28] tabular-nums">
                      {formatTaka(line.amountPaisa)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 rounded-2xl bg-[#E8DEC7] border border-[#234C46]/15 p-4">
                <p className="text-base font-semibold text-[#252A28]">
                  {statementData.closingSentence}
                </p>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => exportStatementPng(statementData)}
                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
                >
                  <ImageDown className="w-4 h-4" />
                  <span>{t.actions.sharePng}</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportStatementPdf(statementData)}
                  className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FAF4E6] border border-[#234C46] text-[#234C46] font-semibold hover:bg-[#EFE2C6] cursor-pointer"
                >
                  <FileDown className="w-4 h-4" />
                  <span>{t.actions.downloadPdf}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Felt Desk: Charge Cards + Deliberate জমা Drop */}
      <section className="space-y-4">
        <div className="desk-header-plaque rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xl font-bold text-[#252A28]">
            {lang === 'bn' ? 'পাওনা ও জমা কার্ডের ডেস্ক' : 'Charges & Payment Desk'}
          </h3>

          {lease && (
            <button
              type="button"
              onClick={() => setShowOpeningForm((v) => !v)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#234C46]/30 bg-[#FAF4E6] text-sm font-semibold text-[#234C46] hover:border-[#234C46] cursor-pointer"
            >
              {t.actions.addOpeningArrears}
            </button>
          )}
        </div>

        {showOpeningForm && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const paisa = parseTakaInputToPaisa(openingAmountStr);
              if (!paisa || paisa <= 0) return;
              await onAddOpeningArrears(tenant.id, paisa, openingNote);
              setOpeningAmountStr('');
              setShowOpeningForm(false);
            }}
            className="card-block-amber rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
          >
            <div>
              <label className="block text-sm font-medium text-[#252A28] mb-1">
                {lang === 'bn' ? 'বিবরণ' : 'Label'}
              </label>
              <input
                type="text"
                value={openingNote}
                onChange={(e) => setOpeningNote(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-[#252A28]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[#252A28] mb-1">
                {lang === 'bn' ? 'পুরনো বাকি টাকা (৳)' : 'Amount (৳)'}
              </label>
              <input
                type="number"
                min="1"
                required
                value={openingAmountStr}
                onChange={(e) => setOpeningAmountStr(e.target.value)}
                placeholder="6500"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-[#252A28] tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#234C46] text-white font-semibold hover:bg-[#1B3C37] cursor-pointer"
            >
              {t.actions.addOpeningArrears}
            </button>
          </form>
        )}

        {/* Row of Colorful Dealt Charge Cards */}
        {tenantCharges.length === 0 ? (
          <div className="card-block-amber rounded-2xl p-6 text-center text-[#5C410C] font-medium">
            {t.empty.charges}
          </div>
        ) : (
          <div className="desk-mat-25d rounded-3xl p-4 sm:p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {tenantCharges.map((chg, idx) => {
                const remaining = getChargeRemainingPaisa(db, chg.id);
                const isSelected = activeCharge?.id === chg.id;
                const statusWord =
                  remaining === 0
                    ? t.moneyWords.jomaHoyeche
                    : remaining < chg.amountPaisa
                      ? t.moneyWords.angshik
                      : t.moneyWords.baki;
                const titleText =
                  chg.chargeType === 'opening_arrears'
                    ? chg.label || t.actions.addOpeningArrears
                    : formatMonthPeriod(chg.periodStart, lang);
                const paletteCls =
                  remaining === 0
                    ? 'card-block-emerald'
                    : CHARGE_PALETTES[idx % CHARGE_PALETTES.length];
                const staggerCls = !reducedMotion
                  ? idx % 2 === 0
                    ? 'sm:-translate-x-1 sm:-rotate-1'
                    : 'sm:translate-x-1 sm:rotate-1'
                  : '';

                return (
                  <button
                    key={chg.id}
                    type="button"
                    onClick={() => {
                      setSelectedChargeId(chg.id);
                      if (remaining > 0) {
                        setJomaInput(String(Math.floor(remaining / 100)));
                      }
                    }}
                    className={`text-center rounded-2xl p-5 transition-all cursor-pointer ${paletteCls} ${staggerCls} ${
                      isSelected ? 'ring-2 ring-[#234C46] scale-[1.02]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2 text-xs font-semibold">
                      <span className="text-[#234C46]">{titleText}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#252A28]">{statusWord}</span>
                    </div>
                    <p className="text-2xl font-bold text-[#252A28] tabular-nums mt-2">
                      {remaining > 0 ? formatTaka(remaining) : formatTaka(chg.amountPaisa)}
                    </p>
                    <p className="text-xs text-[#434B48] mt-1 tabular-nums">
                      {t.moneyWords.pawna}: {formatTaka(chg.amountPaisa)} ·{' '}
                      {formatDateBn(chg.dueDate, lang)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Apply Advance button if tenant has অগ্রিম and an open charge */}
        {advancePaisa > 0 && activeCharge && getChargeRemainingPaisa(db, activeCharge.id) > 0 && (
          <div className="card-block-amber rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-base font-medium text-[#2E2005]">
              {lang === 'bn'
                ? `${formatTaka(advancePaisa)} অগ্রিম জমা আছে — এই পাওনায় সমন্বয় করবেন?`
                : `${formatTaka(advancePaisa)} advance available to apply to this charge.`}
            </p>
            <button
              type="button"
              onClick={async () => {
                const rem = getChargeRemainingPaisa(db, activeCharge.id);
                const toApply = Math.min(advancePaisa, rem);
                const next = applyAdvanceToCharge(db, {
                  tenantId: tenant.id,
                  chargeId: activeCharge.id,
                  amountPaisa: toApply,
                  effectiveDate: todayIsoDhaka(),
                });
                await onUpdateDb(next);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white text-sm font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'অগ্রিম থেকে শোধ করুন' : 'Apply Advance'}
            </button>
          </div>
        )}

        {/* Payment Inputs + Deliberate জমা Drop Zone */}
        {activeCharge && (
          <div className="space-y-4">
            <div className="glass-plaque-ios rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold text-[#153833]">
                {lang === 'bn'
                  ? `নির্বাচিত পাওনা: ${chargePeriodLabel} (${formatTaka(activeCharge.amountPaisa)})`
                  : `Selected Charge: ${chargePeriodLabel} (${formatTaka(activeCharge.amountPaisa)})`}
              </p>
              <button
                type="button"
                data-testid="delete-active-charge-btn"
                onClick={() =>
                  setConfirmDeleteChargeId(
                    confirmDeleteChargeId === activeCharge.id ? null : activeCharge.id,
                  )
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#6A2617]/35 text-xs font-semibold text-[#6A2617] hover:bg-[#F5E1D9] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'এই পাওনা মুছুন' : 'Delete Charge'}</span>
              </button>
            </div>

            {confirmDeleteChargeId === activeCharge.id && (
              <div className="card-block-coral rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-bold text-[#4C190E]">
                  {lang === 'bn'
                    ? `${chargePeriodLabel}-এর পাওনা কার্ডটি কি মুছে ফেলবেন?`
                    : `Delete charge "${chargePeriodLabel}"?`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="confirm-delete-charge-yes"
                    onClick={async () => {
                      const next = deleteChargeCascade(db, activeCharge.id);
                      setConfirmDeleteChargeId(null);
                      setSelectedChargeId('');
                      await onUpdateDb(next);
                    }}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#6A2617] text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'bn' ? 'হ্যাঁ, মুছুন' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteChargeId(null)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs font-medium text-[#252A28] cursor-pointer"
                  >
                    {t.actions.cancel}
                  </button>
                </div>
              </div>
            )}

            <div className="card-block-plum rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="joma-amount-input" className="block text-sm font-medium text-[#252A28] mb-1">
                  {lang === 'bn' ? 'জমা পরিমাণ (৳)' : 'Payment Amount (৳)'}
                </label>
                <input
                  id="joma-amount-input"
                  type="number"
                  min="1"
                  value={jomaInput}
                  onChange={(e) => setJomaInput(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-xl font-bold text-[#252A28] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="joma-method-select" className="block text-sm font-medium text-[#252A28] mb-1">
                  {lang === 'bn' ? 'মাধ্যম (হাতে লেখা তথ্য)' : 'Method (Manual label)'}
                </label>
                <select
                  id="joma-method-select"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-[#252A28]"
                >
                  {Object.entries(METHOD_LABELS[lang]).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="joma-ref-input" className="block text-sm font-medium text-[#252A28] mb-1">
                  {lang === 'bn' ? 'রেফারেন্স / নোট (ঐচ্ছিক)' : 'Reference (Optional)'}
                </label>
                <input
                  id="joma-ref-input"
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: রসিদ নং' : 'Receipt no.'}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-[#252A28]"
                />
              </div>
            </div>

            <DeliberateDropDeck
              testId="joma-drop-deck"
              sentence={paymentSentence}
              cardTitle={t.moneyWords.joma}
              cardSubtitle={`${tenant.fullName} · ${METHOD_LABELS[lang][method]}`}
              cardAmountText={
                parsedJomaPaisa && parsedJomaPaisa > 0 ? formatTaka(parsedJomaPaisa) : undefined
              }
              zoneLabel={t.actions.saveDropZone}
              missedMessage={t.hints.missedDrop}
              waitingMessage={t.hints.saving}
              keyboardButtonLabel={t.actions.saveDropZone}
              reducedMotion={reducedMotion}
              disabled={!parsedJomaPaisa || parsedJomaPaisa <= 0}
              disabledReason={
                lang === 'bn' ? 'আগে বৈধ টাকার পরিমাণ লিখুন' : 'Enter a valid amount first'
              }
              onCommit={async (idempotencyKey) => {
                if (!parsedJomaPaisa || !activeCharge) return;
                const result = recordChargePayment(db, {
                  tenantId: tenant.id,
                  targetChargeId: activeCharge.id,
                  amountPaisa: parsedJomaPaisa,
                  paymentDate: todayIsoDhaka(),
                  method,
                  reference,
                  idempotencyKey,
                });
                await onUpdateDb(result.db);
                if (!result.duplicateIgnored) {
                  setLastReceiptMsg(
                    result.advanceCreatedPaisa > 0
                      ? lang === 'bn'
                        ? `${formatTaka(result.allocatedPaisa)} ভাড়ায় জমা হয়েছে এবং ${formatTaka(
                            result.advanceCreatedPaisa,
                          )} অগ্রিম কার্ডে গেছে।`
                        : `${formatTaka(result.allocatedPaisa)} applied to rent and ${formatTaka(
                            result.advanceCreatedPaisa,
                          )} saved as Advance.`
                      : lang === 'bn'
                        ? `${formatTaka(result.allocatedPaisa)} জমা হয়েছে। এখন কার্ড উল্টে রসিদ শেয়ার করতে পারেন।`
                        : `${formatTaka(result.allocatedPaisa)} recorded. Flip the card to share statement.`,
                  );
                  setReference('');
                }
              }}
            />

            {lastReceiptMsg && (
              <div
                data-testid="payment-committed-receipt"
                className="card-block-emerald rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <p className="text-base font-semibold text-[#144732]">{lastReceiptMsg}</p>
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white text-sm font-semibold cursor-pointer"
                >
                  {t.actions.flipToStatement}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Separate Security Deposit (জামানত) Drop Zone */}
      {lease && (
        <section className="space-y-4 pt-4">
          <div className="desk-header-plaque rounded-2xl px-5 py-3">
            <h3 className="text-lg font-bold text-[#252A28]">
              {t.moneyWords.jamanot} ({lang === 'bn' ? 'ভাড়ার হিসাব থেকে আলাদা' : 'Separate from Rent'})
            </h3>
          </div>
          <div className="card-block-indigo rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="number"
              min="1"
              value={depositInput}
              onChange={(e) => setDepositInput(e.target.value)}
              placeholder={lang === 'bn' ? 'জামানতের পরিমাণ (৳)' : 'Deposit amount (৳)'}
              className="min-h-[48px] px-4 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-lg font-semibold text-[#252A28] tabular-nums"
            />
            <select
              value={depositMethod}
              onChange={(e) => setDepositMethod(e.target.value as PaymentMethod)}
              className="min-h-[48px] px-4 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-[#252A28]"
            >
              {Object.entries(METHOD_LABELS[lang]).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <DeliberateDropDeck
            testId="jamanot-drop-deck"
            sentence={
              lang === 'bn'
                ? 'জামানত শুধু জামানত কার্ডে যাবে — এটি কখনো ভাড়া আয় বা অগ্রিম নয়।'
                : 'Security deposit goes only to the Deposit ledger — never rent income.'
            }
            cardTitle={t.moneyWords.jamanot}
            cardSubtitle={tenant.fullName}
            cardAmountText={
              parseTakaInputToPaisa(depositInput)
                ? formatTaka(parseTakaInputToPaisa(depositInput)!)
                : undefined
            }
            zoneLabel={t.actions.depositDropZone}
            missedMessage={t.hints.missedDrop}
            waitingMessage={t.hints.saving}
            keyboardButtonLabel={t.actions.depositDropZone}
            reducedMotion={reducedMotion}
            disabled={!parseTakaInputToPaisa(depositInput)}
            disabledReason={lang === 'bn' ? 'জামানতের টাকা লিখুন' : 'Enter deposit amount'}
            onCommit={async (idempotencyKey) => {
              const paisa = parseTakaInputToPaisa(depositInput);
              if (!paisa) return;
              const res = recordSecurityDeposit(db, {
                leaseId: lease.id,
                tenantId: tenant.id,
                amountPaisa: paisa,
                effectiveDate: todayIsoDhaka(),
                method: depositMethod,
                idempotencyKey,
              });
              await onUpdateDb(res.db);
              setDepositInput('');
            }}
          />
        </section>
      )}

      {/* Posted Payments & Deliberate Reversal (ফেরত) */}
      {tenantPayments.length > 0 && (
        <section className="space-y-4 pt-4">
          <div className="desk-header-plaque rounded-2xl px-5 py-3">
            <h3 className="text-lg font-bold text-[#252A28]">
              {lang === 'bn' ? 'পূর্বের জমা কার্ডসমূহ' : 'Posted Payment Cards'}
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {tenantPayments.map((pay, idx) => {
              const isReversed = pay.status === 'reversed';
              const isSelectedForReversal = reversingPaymentId === pay.id;
              const payColor = isReversed
                ? 'card-block-coral'
                : idx % 2 === 0
                  ? 'card-block-emerald'
                  : 'card-block-teal';
              const staggerCls = !reducedMotion
                ? idx % 2 === 0
                  ? 'sm:-translate-x-1 sm:-rotate-1'
                  : 'sm:translate-x-1 sm:rotate-1'
                : '';

              return (
                <div
                  key={pay.id}
                  className={`${payColor} ${staggerCls} rounded-2xl p-4 space-y-2 text-center ${
                    isReversed ? 'opacity-75' : ''
                  }`}
                >
                  <div className="flex items-center justify-center gap-2 text-xs">
                    <span className="font-semibold text-[#234C46]">
                      {isReversed ? t.moneyWords.ferot : t.moneyWords.jomaHoyeche}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#434B48]">{formatDateBn(pay.paymentDate, lang)}</span>
                  </div>
                  <p className="text-xl font-bold text-[#252A28] tabular-nums">
                    {formatTaka(pay.amountPaisa)}
                  </p>
                  <p className="text-xs text-[#434B48]">
                    {METHOD_LABELS[lang][pay.method]}
                    {pay.reference ? ` · ${pay.reference}` : ''}
                  </p>
                  {!isReversed && (
                    <button
                      type="button"
                      onClick={() =>
                        setReversingPaymentId(isSelectedForReversal ? null : pay.id)
                      }
                      className="min-h-[44px] w-full mt-2 px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/30 text-sm font-semibold text-[#252A28] hover:border-[#234C46] cursor-pointer"
                    >
                      {isSelectedForReversal
                        ? t.actions.cancel
                        : lang === 'bn'
                          ? 'ফেরত / বাতিল করুন'
                          : 'Reverse Payment'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {reversingPaymentId && (
            <DeliberateDropDeck
              testId="reversal-drop-deck"
              sentence={
                lang === 'bn'
                  ? 'ফেরত দিলে পুরনো কার্ডটি মুছবে না — শুধু ফেরত চিহ্নিত হয়ে বাকি ফিরে আসবে।'
                  : 'Reversing keeps the original card marked reversed and restores unpaid বাকি.'
              }
              cardTitle={t.moneyWords.ferot}
              cardSubtitle={tenant.fullName}
              cardAmountText={formatTaka(
                tenantPayments.find((p) => p.id === reversingPaymentId)?.amountPaisa ?? 0,
              )}
              zoneLabel={t.actions.reverseDropZone}
              missedMessage={t.hints.missedDrop}
              waitingMessage={t.hints.saving}
              keyboardButtonLabel={t.actions.reverseDropZone}
              reducedMotion={reducedMotion}
              onCommit={async () => {
                const next = reversePayment(db, reversingPaymentId, todayIsoDhaka());
                await onUpdateDb(next);
                setReversingPaymentId(null);
              }}
            />
          )}
        </section>
      )}
    </div>
  );
};
