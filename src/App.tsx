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
import { Lock } from 'lucide-react';

type DeskKey = 'home' | 'buildings' | 'tenants' | 'loans' | 'more';

export function App() {
  const [db, setDb] = useState<NibashDatabase | null>(null);
  const [desk, setDesk] = useState<DeskKey>('home');
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);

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

  if (!db) {
    return (
      <div className="min-h-screen bg-[#F3F0E8] flex items-center justify-center p-6">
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
      <div className="min-h-screen bg-[#F3F0E8] flex items-center justify-center p-6">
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
          <div className="w-12 h-12 rounded-2xl bg-[#F3F0E8] mx-auto flex items-center justify-center text-[#234C46]">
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
            className="w-full min-h-[48px] px-4 rounded-xl border border-[#234C46]/25 text-center text-xl tracking-widest tabular-nums"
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
      className="min-h-screen bg-[#F3F0E8] text-[#252A28] flex flex-col"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      {/* Clean 3-Zone Top Bar with Deck Marks */}
      <header className="sticky top-0 z-30 bg-[#F3F0E8]/95 backdrop-blur-sm border-b border-[#234C46]/12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              setDesk('home');
              setActiveTenantId(null);
            }}
            className="text-xl font-bold text-[#234C46] whitespace-nowrap shrink-0"
          >
            {t.appName}
          </a>

          {/* Row of small deck marks (not a Material bottom bar) */}
          <nav aria-label="Desks" className="hidden md:flex items-center gap-2">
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
                  className={`min-h-[44px] px-4 py-2 text-base font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    isActive
                      ? 'border-[#234C46] text-[#234C46] font-bold'
                      : 'border-transparent text-[#525B57] hover:text-[#252A28]'
                  }`}
                >
                  {mark.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-sm font-medium text-[#525B57] whitespace-nowrap truncate max-w-[160px]">
              {db.owner.displayName}
            </span>
          </div>
        </div>
      </header>

      {/* Main Physical Desk Canvas */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12">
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
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#F3F0E8]/95 border-t border-[#234C46]/15 px-2 py-1.5 flex items-center justify-around"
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
