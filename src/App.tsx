import React, { useEffect, useState } from 'react';
import { addOpeningArrearsCharge, clearAllLedgerData } from './core/accounting';
import { hashPin } from './core/crypto';
import { todayIsoDhaka } from './core/format';
import { COPY } from './core/i18n';
import { loadEncryptedDatabase, saveEncryptedDatabase } from './core/storage';
import type { NibashDatabase } from './core/types';
import { BuildingsDesk } from './components/BuildingsDesk';
import { FinanceDesk } from './components/FinanceDesk';
import { HomeDesk } from './components/HomeDesk';
import { MoreDesk } from './components/MoreDesk';
import { TenantPaymentDesk } from './components/TenantPaymentDesk';
import { TenantsDesk } from './components/TenantsDesk';
import { VaultRecoveryScreen } from './components/VaultRecoveryScreen';
import {
  setAmbientMusicEnabled,
  startAmbientMusic,
} from './physics/tactileAudio';
import { Building2, Home, Lock, RotateCcw, Settings, Upload, Users, Volume2, VolumeX, Wallet } from 'lucide-react';

import bgHome from './assets/images/desk_bg_home_1796984812760.jpg';
import bgBuildings from './assets/images/desk_bg_buildings_1796984814333.jpg';
import bgTenants from './assets/images/desk_bg_tenants_1796984814691.jpg';
import bgLoans from './assets/images/desk_bg_loans_1796984815430.jpg';
import bgMore from './assets/images/desk_bg_more_1796984815203.jpg';

type DeskKey = 'home' | 'buildings' | 'tenants' | 'finance' | 'more';

const DESK_BACKGROUNDS: Record<DeskKey, string> = {
  home: bgHome,
  buildings: bgBuildings,
  tenants: bgTenants,
  finance: bgLoans,
  more: bgMore,
};

export function App() {
  const [db, setDb] = useState<NibashDatabase | null>(null);
  const [desk, setDesk] = useState<DeskKey>('home');
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [musicOn, setMusicOn] = useState(true);
  const [confirmHeaderReset, setConfirmHeaderReset] = useState(false);

  useEffect(() => {
    const startOnGesture = () => {
      if (musicOn) {
        startAmbientMusic();
      }
      window.removeEventListener('pointerdown', startOnGesture);
      window.removeEventListener('keydown', startOnGesture);
    };
    window.addEventListener('pointerdown', startOnGesture, { once: true });
    window.addEventListener('keydown', startOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', startOnGesture);
      window.removeEventListener('keydown', startOnGesture);
    };
  }, [musicOn]);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq) {
      setSystemReducedMotion(mq.matches);
      const listener = (e: MediaQueryListEvent) => setSystemReducedMotion(e.matches);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, []);

  const [corruptionError, setCorruptionError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    loadEncryptedDatabase().then(({ db: loaded, corruptionError: err }) => {
      if (!mounted) return;
      if (err) {
        setCorruptionError(err);
        return;
      }
      setDb(loaded);
      const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
      if (loaded.owner.pinHash && !autostart) {
        setLocked(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const updateDb = async (next: NibashDatabase) => {
    setDb(next);
    await saveEncryptedDatabase(next);
  };

  const handleQuickLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !db) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      await updateDb({
        ...db,
        owner: { ...db.owner, logoDataUrl: dataUrl },
      });
    };
    reader.readAsDataURL(file);
  };

  if (corruptionError) {
    return (
      <VaultRecoveryScreen
        errorMessage={corruptionError}
        onRecovered={async (recoveredDb) => {
          setDb(recoveredDb);
          await saveEncryptedDatabase(recoveredDb);
          setCorruptionError(null);
        }}
      />
    );
  }

  if (!db) {
    return (
      <div className="min-h-screen bg-[#E9E0CE] flex items-center justify-center p-6">
        <div className="card-physical rounded-2xl px-8 py-6 text-lg font-semibold text-[#234C46]">
          নিবাস ফ্লো খুলছে...
        </div>
      </div>
    );
  }

  const lang = db.owner.preferredLanguage ?? 'bn';
  const t = COPY[lang];
  const reducedMotion = Boolean(db.owner.reducedMotion || systemReducedMotion);

  if (locked && db.owner.pinHash) {
    return (
      <div className="relative min-h-screen flex items-center justify-center p-6 overflow-hidden">
        <img
          src={DESK_BACKGROUNDS.home}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="fixed inset-0 w-full h-full object-cover -z-20"
        />
        <div className="fixed inset-0 bg-[#E6DCC8]/65 backdrop-blur-[2px] -z-10" aria-hidden="true" />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const h = await hashPin(pinEntry, db.owner.id);
            if (h === db.owner.pinHash) {
              setLocked(false);
              setPinEntry('');
              setPinError(null);
            } else {
              setPinError(lang === 'bn' ? 'পিন নম্বর মেলেনি' : 'Incorrect PIN');
            }
          }}
          className="card-physical-lifted rounded-3xl p-8 w-full max-w-sm space-y-5 text-center"
        >
          <div className="w-12 h-12 rounded-2xl bg-[#234C46]/10 mx-auto flex items-center justify-center text-[#234C46]">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#252A28]">{t.appName}</h1>
            <p className="text-sm text-[#525B57] mt-1">
              {lang === 'bn' ? 'হিসাবখাতা খুলতে পিন দিন' : 'Enter PIN to unlock'}
            </p>
          </div>
          <input
            type="password"
            inputMode="numeric"
            value={pinEntry}
            onChange={(e) => setPinEntry(e.target.value)}
            placeholder="••••"
            className="w-full min-h-[48px] px-4 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] text-center text-xl tracking-widest tabular-nums"
          />
          {pinError && <p className="text-sm font-medium text-[#252A28]">{pinError}</p>}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
          >
            {lang === 'bn' ? 'খুলুন' : 'Unlock'}
          </button>
        </form>
      </div>
    );
  }

  const activeTenant = activeTenantId
    ? db.tenants.find((ten) => ten.id === activeTenantId) ?? null
    : null;

  const deskItems: Array<{
    key: DeskKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'home', label: t.desks.home, icon: Home },
    { key: 'buildings', label: t.desks.buildings, icon: Building2 },
    { key: 'tenants', label: t.desks.tenants, icon: Users },
    { key: 'finance', label: lang === 'bn' ? 'ফাইন্যান্স' : 'Finance', icon: Wallet },
    { key: 'more', label: t.desks.more, icon: Settings },
  ];

  const showQuickReset = db.owner.showTestingReset !== false;

  const openTenantCard = (tenantId: string) => {
    setActiveTenantId(tenantId);
    setDesk('tenants');
  };

  return (
    <div
      className="relative isolate min-h-screen text-[#252A28] flex flex-col"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-active-desk={desk}
    >
      {/* Per-Department Full-Bleed AI Environment Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none bg-[#DFD4BC] overflow-hidden" aria-hidden="true">
        <img
          key={desk}
          src={DESK_BACKGROUNDS[desk]}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-opacity duration-500"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#2E251A]/15 via-[#EAE0CC]/14 to-[#241C13]/25"
          aria-hidden="true"
        />
      </div>

      {/* Centered 2.5D Brand Plaque + Colorful 2.5D Tab Navigation Header */}
      <header className="sticky top-0 z-30 bg-white/15 backdrop-blur-[5px] border-b border-white/40 shadow-sm">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-[68px] grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
          {/* Left Zone: Desktop Navigation */}
          <div className="flex items-center">
            <nav aria-label="Desks" className="hidden md:flex items-center gap-2">
              {deskItems.map((item) => {
                const isActive = desk === item.key;
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-testid={`desk-mark-${item.key}`}
                    onClick={() => {
                      setDesk(item.key);
                      if (item.key !== 'tenants') setActiveTenantId(null);
                    }}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-sm lg:text-[15px] font-semibold inline-flex items-center gap-2 transition-all duration-200 cursor-pointer ${
                      isActive
                        ? 'bg-[#234C46] text-white shadow-[0_0_16px_rgba(35,76,70,0.55)] font-bold scale-105'
                        : 'bg-white/30 text-black hover:bg-black/10'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-black'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Center Zone: 2.5D Brand Title Plaque + Logo Upload Slot */}
          <div className="justify-self-center flex items-center gap-2 shrink-0 brand-plaque-25d px-3 py-1.5">
            <label
              title={lang === 'bn' ? 'নিজস্ব লোগো বসান' : 'Upload custom logo'}
              data-testid="brand-logo-slot"
              className="w-9 h-9 rounded-lg border border-dashed border-white/60 bg-white/15 hover:bg-white/25 flex items-center justify-center overflow-hidden cursor-pointer shrink-0 transition-colors"
            >
              {db.owner.logoDataUrl ? (
                <img
                  src={db.owner.logoDataUrl}
                  alt={t.appName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="flex flex-col items-center justify-center text-white leading-none">
                  <Upload className="w-3.5 h-3.5 mb-0.5" />
                  <span className="text-[8px] font-bold">{lang === 'bn' ? 'লোগো' : 'Logo'}</span>
                </span>
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleQuickLogoUpload}
                className="sr-only"
                aria-label={lang === 'bn' ? 'নিজস্ব লোগো আপলোড করুন' : 'Upload custom logo'}
              />
            </label>

            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                setDesk('home');
                setActiveTenantId(null);
              }}
              className="text-lg sm:text-xl font-bold text-white whitespace-nowrap shrink-0 tracking-tight pr-1"
            >
              {t.appName}
            </a>
          </div>

          {/* Right Zone: Hideable Testing Reset + Ambient Music 2.5D Blocks */}
          <div className="justify-self-end flex items-center gap-2 shrink-0">
            {showQuickReset && (
              <button
                type="button"
                data-testid="header-quick-reset-btn"
                onClick={() => setConfirmHeaderReset((v) => !v)}
                className="tab-25d-base tab-25d-buildings min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'রিসেট' : 'Reset'}</span>
              </button>
            )}

            <button
              type="button"
              data-testid="ambient-music-toggle"
              aria-pressed={musicOn}
              aria-label={
                musicOn
                  ? lang === 'bn'
                    ? 'আবহ সংগীত বন্ধ করুন'
                    : 'Mute ambient music'
                  : lang === 'bn'
                    ? 'আবহ সংগীত চালু করুন'
                    : 'Play ambient music'
              }
              onClick={() => {
                const next = !musicOn;
                setMusicOn(next);
                setAmbientMusicEnabled(next);
              }}
              className="tab-25d-base tab-25d-tenants min-h-[40px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {musicOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{lang === 'bn' ? 'সংগীত' : 'Music'}</span>
            </button>
          </div>
        </div>

        {/* Confirm Testing Reset Drawer inside Header */}
        {confirmHeaderReset && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pb-3">
            <div
              role="dialog"
              aria-modal="true"
              data-testid="header-reset-confirm-box"
              className="card-block-coral rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-xs sm:text-sm font-bold text-[#4C190E]">
                {lang === 'bn'
                  ? 'সব বাড়ি, ইউনিট, মানুষ, ভাড়া, খরচ ও লোন মুছে একদম খালি খাতা রিসেট করবেন? (পরে আরও > সেটিংস থেকে এই রিসেট বাটন লুকিয়ে রাখতে পারবেন)'
                  : 'Reset entire ledger to empty? (You can hide this Reset button later in More > Settings)'}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="header-reset-confirm-yes"
                  onClick={async () => {
                    await updateDb(clearAllLedgerData(db));
                    setConfirmHeaderReset(false);
                    setActiveTenantId(null);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#6A2617] text-white text-xs font-bold cursor-pointer"
                >
                  {lang === 'bn' ? 'হ্যাঁ, রিসেট করুন' : 'Yes, Reset'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmHeaderReset(false)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs font-semibold text-[#252A28] cursor-pointer"
                >
                  {t.actions.cancel}
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Physical Desk Canvas */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12">
        {desk === 'home' && (
          <HomeDesk
            db={db}
            lang={lang}
            reducedMotion={reducedMotion}
            onUpdateDb={updateDb}
            onOpenTenant={openTenantCard}
          />
        )}

        {desk === 'buildings' && (
          <BuildingsDesk
            db={db}
            lang={lang}
            reducedMotion={reducedMotion}
            onUpdateDb={updateDb}
            onOpenTenant={openTenantCard}
          />
        )}

        {desk === 'tenants' && !activeTenant && (
          <TenantsDesk
            db={db}
            lang={lang}
            reducedMotion={reducedMotion}
            onUpdateDb={updateDb}
            onOpenTenant={openTenantCard}
          />
        )}

        {desk === 'tenants' && activeTenant && (
          <TenantPaymentDesk
            db={db}
            tenant={activeTenant}
            lang={lang}
            reducedMotion={reducedMotion}
            onUpdateDb={updateDb}
            onBack={() => setActiveTenantId(null)}
            onAddOpeningArrears={async (tenantId, amountPaisa, label) => {
              const lease =
                db.leases.find((l) => l.tenantId === tenantId && l.status === 'active') ??
                db.leases.find((l) => l.tenantId === tenantId);
              const unit = lease ? db.units.find((u) => u.id === lease.unitId) : undefined;
              if (!unit) return;
              const next = addOpeningArrearsCharge(db, {
                tenantId,
                unitId: unit.id,
                propertyId: unit.propertyId,
                leaseId: lease?.id,
                amountPaisa,
                issueDate: todayIsoDhaka(),
                label,
              });
              await updateDb(next);
            }}
          />
        )}

        {desk === 'finance' && (
          <FinanceDesk
            db={db}
            lang={lang}
            reducedMotion={reducedMotion}
            onUpdateDb={updateDb}
          />
        )}

        {desk === 'more' && (
          <MoreDesk
            db={db}
            lang={lang}
            reducedMotion={reducedMotion}
            onUpdateDb={updateDb}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation: Black Monochrome Icons with Active Brand Glow */}
      <nav
        aria-label="Mobile Desks"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#F3F0E8]/94 backdrop-blur-[12px] border-t border-[#234C46]/20 px-2 py-2 flex items-center justify-around gap-1 shadow-[0_-6px_22px_rgba(0,0,0,0.14)]"
      >
        {deskItems.map((item) => {
          const isActive = desk === item.key;
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              data-testid={`mobile-desk-mark-${item.key}`}
              onClick={() => {
                setDesk(item.key);
                if (item.key !== 'tenants') setActiveTenantId(null);
              }}
              className={`flex flex-col items-center justify-center flex-1 py-1.5 px-1 rounded-2xl transition-all duration-200 cursor-pointer ${
                isActive
                  ? 'bg-[#234C46] text-white shadow-[0_0_20px_rgba(35,76,70,0.6)] scale-105'
                  : 'text-black hover:bg-black/5'
              }`}
            >
              <Icon className={`w-5 h-5 mb-0.5 ${isActive ? 'text-white' : 'text-black'}`} />
              <span className={`text-[11px] font-semibold tracking-tight ${isActive ? 'text-white font-bold' : 'text-black'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
