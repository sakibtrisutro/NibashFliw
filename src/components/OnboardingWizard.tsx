import React, { useState } from 'react';
import { Check, DatabaseZap, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { hashPin } from '../core/crypto';
import { createEmptyDatabase, createSeedDatabase } from '../core/seed';
import type { AppLanguage, NibashDatabase } from '../core/types';
import { LogoMark } from './ui/LogoMark';

interface OnboardingWizardProps {
  db: NibashDatabase;
  onComplete: (nextDb: NibashDatabase) => Promise<void>;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({ db, onComplete }) => {
  const [lang, setLang] = useState<AppLanguage>(db.owner.preferredLanguage ?? 'bn');
  const [ownerName, setOwnerName] = useState(
    db.owner.displayName && db.owner.displayName !== 'বাড়িওয়ালা' ? db.owner.displayName : '',
  );
  const [defaultDueDay, setDefaultDueDay] = useState(String(db.owner.defaultDueDay || 5));
  const [pinInput, setPinInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const isBn = lang === 'bn';

  const finishSetup = async (mode: 'blank' | 'sample') => {
    if (pinInput.trim() && (pinInput.trim().length < 4 || pinInput.trim().length > 6)) {
      setErr(isBn ? 'পিন দিলে ৪ থেকে ৬ সংখ্যার হতে হবে।' : 'PIN must be 4-6 digits.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const dueDayNum = Math.max(1, Math.min(28, Number.parseInt(defaultDueDay, 10) || 5));
      const base =
        mode === 'sample' ? createSeedDatabase(db.owner.id) : createEmptyDatabase(db.owner.id);
      const pinHash = pinInput.trim() ? await hashPin(pinInput.trim(), db.owner.id) : db.owner.pinHash;

      const finalDb: NibashDatabase = {
        ...base,
        owner: {
          ...base.owner,
          displayName:
            ownerName.trim() ||
            (mode === 'sample' ? base.owner.displayName : isBn ? 'বাড়িওয়ালা' : 'Owner'),
          preferredLanguage: lang,
          defaultDueDay: dueDayNum,
          pinHash,
          onboardingCompleted: true,
        },
      };
      await onComplete(finalDb);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেটআপ সম্পন্ন করা যায়নি');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="onboarding-wizard"
      className="min-h-screen bg-gradient-to-br from-[#EFE6D2] via-[#F4EFE4] to-[#DCE8E4] flex items-center justify-center p-4 sm:p-6"
    >
      <div className="glass-plate-ios max-w-2xl w-full p-5 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LogoMark
            size={48}
            customLogoUrl={db.owner.logoDataUrl}
            showWordmark
            subtitle={isBn ? 'অফলাইন ব্যক্তিগত হিসাবখাতা' : 'Offline Private Property Ledger'}
          />

          <div className="inline-flex rounded-xl bg-[#FAF4E6] border border-[#234C46]/20 p-1">
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                lang === 'bn' ? 'bg-[#234C46] text-white' : 'text-[#3C4641]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                lang === 'en' ? 'bg-[#234C46] text-white' : 'text-[#3C4641]'
              }`}
            >
              English
            </button>
          </div>
        </div>

        <div className="card-block-teal rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex items-center gap-2 text-[#153833] font-bold text-base">
            <ShieldCheck className="w-5 h-5 text-[#234C46]" />
            <span>
              {isBn
                ? 'আপনার তথ্য শুধু আপনার ডিভাইসে এনক্রিপ্টেড থাকে'
                : 'Your data stays encrypted on this device'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#2D4A45] leading-relaxed">
            {isBn
              ? 'নিবাস ফ্লো সম্পূর্ণ অফলাইন-প্রথম হিসাবখাতা। কোনো বাধ্যতামূলক অ্যাকাউন্ট নেই — তবে ব্রাউজার ক্লিয়ার বা ফোন বদলের আগে মাঝে মাঝে "আরও > ব্যাকআপ" থেকে পাসওয়ার্ড-সুরক্ষিত .nibash ব্যাকআপ রেখে দিন।'
              : 'NibashFlow runs completely offline without accounts. Remember to export an encrypted .nibash backup occasionally in More > Backup before clearing browser storage or switching devices.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="onboard-owner-name" className="block text-sm font-semibold text-[#252A28] mb-1">
              {isBn ? 'আপনার নাম / প্রতিষ্ঠানের নাম (ঐচ্ছিক)' : 'Your Name / House Name (Optional)'}
            </label>
            <input
              id="onboard-owner-name"
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder={isBn ? 'যেমন: মোঃ আব্দুর রহমান' : 'e.g. Md. Rahman'}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            />
          </div>

          <div>
            <label htmlFor="onboard-due-day" className="block text-sm font-semibold text-[#252A28] mb-1">
              {isBn ? 'ভাড়ার তারিখ (১-২৮)' : 'Default Due Day (1-28)'}
            </label>
            <input
              id="onboard-due-day"
              type="number"
              min="1"
              max="28"
              value={defaultDueDay}
              onChange={(e) => setDefaultDueDay(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
            />
          </div>
        </div>

        <div className="card-physical rounded-2xl p-4 space-y-2">
          <label htmlFor="onboard-pin" className="text-sm font-semibold text-[#252A28] flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#234C46]" />
            <span>
              {isBn ? 'ঐচ্ছিক অ্যাপ পিন লক (৪-৬ সংখ্যা, না দিলেও চলবে)' : 'Optional App PIN Lock (4-6 digits)'}
            </span>
          </label>
          <input
            id="onboard-pin"
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
            placeholder={isBn ? 'খালি রাখলে সরাসরি খুলবে' : 'Leave blank for no PIN'}
            className="w-full sm:max-w-xs min-h-[44px] px-3.5 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
          />
        </div>

        {err && (
          <p role="alert" className="text-sm font-semibold text-[#6A2617]">
            {err}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            disabled={busy}
            data-testid="onboarding-start-blank-btn"
            onClick={() => finishSetup('blank')}
            className="min-h-[54px] px-5 py-3 rounded-2xl bg-[#234C46] text-white font-bold flex items-center justify-center gap-2 hover:bg-[#1A3B36] shadow-md cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>{isBn ? 'খালি খাতা শুরু করুন' : 'Start Blank Ledger'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            data-testid="onboarding-load-sample-btn"
            onClick={() => finishSetup('sample')}
            className="min-h-[54px] px-5 py-3 rounded-2xl bg-[#FAF4E6] border-2 border-[#234C46]/35 text-[#234C46] font-bold flex items-center justify-center gap-2 hover:bg-[#EFE2C6] cursor-pointer disabled:opacity-50"
          >
            <DatabaseZap className="w-4 h-4" />
            <span>{isBn ? 'নমুনা ডেটা দিয়ে দেখুন' : 'Explore with Sample Data'}</span>
          </button>
        </div>

        <div className="text-center">
          <button
            type="button"
            disabled={busy}
            data-testid="onboarding-skip-btn"
            onClick={() => finishSetup('blank')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#525B57] underline cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isBn ? 'এখন স্কিপ করে সরাসরি প্রবেশ করুন' : 'Skip for now'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
