import React, { useEffect, useState } from 'react';
import { addOpeningArrearsCharge } from './core/accounting';
import { hashPin } from './core/crypto';
import { todayIsoDhaka } from './core/format';
import { COPY } from './core/i18n';
import { loadEncryptedDatabase, saveEncryptedDatabase } from './core/storage';
import type { NibashDatabase } from './core/types';
import { BuildingsDesk } from './components/BuildingsDesk';
import { HomeDesk } from './components/HomeDesk';
import { LoansDesk } from './components/LoansDesk';
import { MoreDesk } from './components/MoreDesk';
import { TenantPaymentDesk } from './components/TenantPaymentDesk';
import { TenantsDesk } from './components/TenantsDesk';
import {
  setAmbientMusicEnabled,
  startAmbientMusic,
} from './physics/tactileAudio';
import { Lock, Upload, Volume2, VolumeX } from 'lucide-react';

import bgHome from './assets/images/desk_bg_home_1796984812760.jpg';
import bgBuildings from './assets/images/desk_bg_buildings_1796984814333.jpg';
import bgTenants from './assets/images/desk_bg_tenants_1796984814691.jpg';
import bgLoans from './assets/images/desk_bg_loans_1796984815430.jpg';
import bgMore from './assets/images/desk_bg_more_1796984815203.jpg';

type DeskKey = 'home' | 'buildings' | 'tenants' | 'loans' | 'more';

const DESK_BACKGROUNDS: Record<DeskKey, string> = {
  home: bgHome,
  buildings: bgBuildings,
  tenants: bgTenants,
  loans: bgLoans,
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

  useEffect(() => {
    let mounted = true;
    loadEncryptedDatabase().then(({ db: loaded }) => {
      if (!mounted) return;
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

  const deckMarks: Array<{ key: DeskKey; label: string }> = [
    { key: 'home', label: t.desks.home },
    { key: 'buildings', label: t.desks.buildings },
    { key: 'tenants', label: t.desks.tenants },
    { key: 'loans', label: t.desks.loans },
    { key: 'more', label: t.desks.more },
  ];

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

      {/* Centered Brand + Logo Slot Header */}
      <header className="sticky top-0 z-30 bg-[#EFE6D2]/88 backdrop-blur-md border-b border-[#234C46]/18 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          {/* Left Zone: Desktop Navigation Marks */}
          <div className="flex items-center">
            <nav aria-label="Desks" className="hidden md:flex items-center gap-1 lg:gap-2">
              {deckMarks.map((mark) => {
                const isActive = desk === mark.key;
                return (
                  <button
                    key={mark.key}
                    type="button"
                    data-testid={`desk-mark-${mark.key}`}
                    onClick={() => {
                      setDesk(mark.key);
                      if (mark.key !== 'tenants') setActiveTenantId(null);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 text-sm lg:text-base font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                      isActive
                        ? 'border-[#234C46] text-[#234C46] font-bold'
                        : 'border-transparent text-[#464F4B] hover:text-[#234C46]'
                    }`}
                  >
                    {mark.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Center Zone: Dedicated Logo Slot + Centered NibashFlow Title */}
          <div className="justify-self-center flex items-center gap-2.5 shrink-0">
            <label
              title={lang === 'bn' ? 'নিজস্ব লোগো বসান' : 'Upload custom logo'}
              data-testid="brand-logo-slot"
              className="w-10 h-10 rounded-xl border border-dashed border-[#234C46]/45 bg-[#FAF3E3] hover:border-[#234C46] flex items-center justify-center overflow-hidden cursor-pointer shadow-sm shrink-0 transition-colors"
            >
              {db.owner.logoDataUrl ? (
                <img
                  src={db.owner.logoDataUrl}
                  alt={t.appName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="flex flex-col items-center justify-center text-[#234C46] leading-none">
                  <Upload className="w-3.5 h-3.5 mb-0.5" />
                  <span className="text-[9px] font-bold">{lang === 'bn' ? 'লোগো' : 'Logo'}</span>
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
              className="text-xl sm:text-2xl font-bold text-[#234C46] whitespace-nowrap shrink-0 tracking-tight"
            >
              {t.appName}
            </a>
          </div>

          {/* Right Zone: Ambient Music Control */}
          <div className="justify-self-end flex items-center gap-3 shrink-0">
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
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs font-semibold text-[#234C46] hover:border-[#234C46] whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              {musicOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{lang === 'bn' ? 'সংগীত' : 'Music'}</span>
            </button>
          </div>
        </div>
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

        {desk === 'loans' && (
          <LoansDesk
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

      {/* Mobile Compact Deck Marks (under 15% height cap) */}
      <nav
        aria-label="Mobile Desks"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#EFE6D2]/94 backdrop-blur-md border-t border-[#234C46]/18 px-2 py-1.5 flex items-center justify-around"
      >
        {deckMarks.map((mark) => {
          const isActive = desk === mark.key;
          return (
            <button
              key={mark.key}
              type="button"
              data-testid={`mobile-desk-mark-${mark.key}`}
              onClick={() => {
                setDesk(mark.key);
                if (mark.key !== 'tenants') setActiveTenantId(null);
              }}
              className={`min-h-[44px] px-2.5 py-1.5 text-sm font-medium whitespace-nowrap cursor-pointer border-b-2 ${
                isActive
                  ? 'border-[#234C46] text-[#234C46] font-bold'
                  : 'border-transparent text-[#525B57]'
              }`}
            >
              {mark.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
