import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import type { AppLanguage } from '../../core/types';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallBannerProps {
  lang: AppLanguage;
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({ lang }) => {
  const { canInstallNatively, isInstalled, isIos, promptInstall } = usePWAInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem('nibashflow_pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  if (isInstalled || dismissed || (!canInstallNatively && !isIos)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem('nibashflow_pwa_banner_dismissed', '1');
    } catch {
      // ignore
    }
  };

  return (
    <div
      data-testid="pwa-install-banner"
      className="glass-surface-warm rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 mb-4"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[#234C46] text-white flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-bold text-[#1D322E] truncate">
            {lang === 'bn'
              ? 'অ্যাপ হিসেবে ফোনে ইনস্টল করুন (PWA Ready)'
              : 'Install NibashFlow as an Offline App'}
          </p>
          <p className="text-[11px] text-[#4A5550] truncate">
            {isIos
              ? lang === 'bn'
                ? 'Safari Share > "Add to Home Screen" চাপুন'
                : 'Tap Safari Share > "Add to Home Screen"'
              : lang === 'bn'
                ? 'ইন্টারনেট ছাড়াই দ্রুত খুলবে ও নিরাপদে চলবে'
                : 'Runs offline directly from your home screen'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {canInstallNatively && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#234C46] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'bn' ? 'ইনস্টল' : 'Install'}</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Dismiss'}
          className="w-8 h-8 rounded-lg hover:bg-black/5 flex items-center justify-center text-[#525B57] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
