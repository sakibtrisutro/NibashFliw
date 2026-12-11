import React, { useState } from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert, Upload } from 'lucide-react';
import type { EncryptedBackupEnvelope } from '../core/crypto';
import { restorePortableBackupArchive, unlockAndResetCorruptedVault } from '../core/storage';
import type { NibashDatabase } from '../core/types';
import { LogoMark } from './ui/LogoMark';

interface VaultRecoveryScreenProps {
  errorMessage: string;
  onRecovered: (db: NibashDatabase) => void;
}

export const VaultRecoveryScreen: React.FC<VaultRecoveryScreenProps> = ({
  errorMessage,
  onRecovered,
}) => {
  const [staged, setStaged] = useState<EncryptedBackupEnvelope | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [showResetBox, setShowResetBox] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');

  const handleChooseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EncryptedBackupEnvelope;
      if (parsed.format !== 'nibash-archive-v1' && parsed.format !== 'nibash-archive-v2') {
        throw new Error('ফাইলটি সঠিক .nibash ব্যাকআপ ফরম্যাটে নেই');
      }
      setStaged(parsed);
      setFileName(file.name);
    } catch (err) {
      setStaged(null);
      setStatusError(err instanceof Error ? err.message : 'ব্যাকআপ ফাইল পড়া যায়নি');
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staged || !password) return;
    setBusy(true);
    setStatusError(null);
    try {
      const res = await restorePortableBackupArchive(staged, password, null);
      onRecovered(res.db);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'ব্যাকআপ পুনরুদ্ধার ব্যর্থ হয়েছে — পাসওয়ার্ড যাচাই করুন',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleHardReset = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') return;
    setBusy(true);
    setStatusError(null);
    try {
      const fresh = await unlockAndResetCorruptedVault();
      onRecovered(fresh);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'রিসেট ব্যর্থ হয়েছে');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="vault-recovery-screen"
      className="min-h-screen bg-[#E8DFCC] flex items-center justify-center p-4 sm:p-6"
    >
      <div className="glass-plate-ios max-w-lg w-full p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <LogoMark size={44} showWordmark subtitle="সুরক্ষিত ডেটা পুনরুদ্ধার" />
          <div className="w-10 h-10 rounded-xl bg-[#D65045]/15 text-[#9C2B20] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
        </div>

        <div className="card-block-coral rounded-2xl p-4 space-y-2 text-left">
          <h1 className="text-lg font-bold text-[#4C190E]">
            এনক্রিপ্টেড ভল্ট খুলতে সমস্যা হয়েছে
          </h1>
          <p className="text-sm text-[#6A2617]">
            আপনার বর্তমান ডেটা অক্ষত রাখার জন্য স্বয়ংক্রিয় ওভাররাইট বন্ধ রাখা হয়েছে। পুরনো .nibash ব্যাকআপ থেকে হিসাব ফেরত আনুন অথবা নিশ্চিত হয়ে নতুন খাতা শুরু করুন।
          </p>
          <p className="text-xs font-mono text-[#752E1E] break-all">{errorMessage}</p>
        </div>

        <form onSubmit={handleRestore} className="card-physical rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-[#234C46]">
            ১. ব্যাকআপ ফাইল (.nibash) থেকে পুনরুদ্ধার করুন
          </h2>

          <label className="min-h-[46px] px-4 rounded-xl bg-[#FAF4E6] border border-[#234C46]/35 text-[#234C46] font-semibold flex items-center justify-center gap-2 cursor-pointer hover:bg-[#EFE2C6]">
            <Upload className="w-4 h-4" />
            <span>{fileName ? fileName : '.nibash ব্যাকআপ ফাইল বাছুন'}</span>
            <input
              type="file"
              accept=".nibash,application/json"
              onChange={handleChooseFile}
              className="sr-only"
            />
          </label>

          {staged && (
            <div className="space-y-3 pt-1">
              <p className="text-xs text-[#46514C]">
                ফাইলের তথ্য: {staged.summary.propertyCount} বাড়ি · {staged.summary.tenantCount} ভাড়াটিয়া ·{' '}
                {staged.summary.paymentCount} জমা
              </p>
              <div>
                <label htmlFor="recovery-pw" className="block text-sm font-medium mb-1">
                  ব্যাকআপ পাসওয়ার্ড
                </label>
                <input
                  id="recovery-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !password}
                className="w-full min-h-[46px] rounded-xl bg-[#234C46] text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'পুনরুদ্ধার হচ্ছে...' : 'ব্যাকআপ থেকে খাতা ফেরত আনুন'}
              </button>
            </div>
          )}
        </form>

        {statusError && (
          <p role="alert" className="text-sm font-semibold text-[#6A2617]">
            {statusError}
          </p>
        )}

        <div className="pt-2 border-t border-[#234C46]/15 space-y-3">
          {!showResetBox ? (
            <button
              type="button"
              onClick={() => setShowResetBox(true)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-[#6A2617] underline cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>ব্যাকআপ না থাকলে সব মুছে নতুন খালি খাতা শুরু করুন</span>
            </button>
          ) : (
            <div className="card-block-amber rounded-2xl p-4 space-y-3">
              <p className="text-xs font-bold text-[#4C190E]">
                সতর্কতা: এটি বর্তমান অপাঠ্য ভল্ট ও সংরক্ষিত নথি মুছে নতুন খালি খাতা তৈরি করবে। নিশ্চিত করতে নিচে RESET লিখুন।
              </p>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET"
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#6A2617]/30 bg-[#FAF4E6] text-sm font-mono"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                  onClick={handleHardReset}
                  className="min-h-[42px] px-4 rounded-xl bg-[#6A2617] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>নিশ্চিত রিসেট করুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowResetBox(false);
                    setResetConfirmText('');
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs font-semibold cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
