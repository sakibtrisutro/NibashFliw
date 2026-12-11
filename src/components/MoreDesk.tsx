import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  decryptBackupWithPassword,
  decryptBytesWithKey,
  encryptBackupWithPassword,
  encryptBytesWithKey,
  hashPin,
  sha256Hex,
  type EncryptedBackupEnvelope,
} from '../core/crypto';
import { formatDateBn, todayIsoDhaka } from '../core/format';
import {
  deleteDriveBackupFile,
  downloadDriveBackupFile,
  getCachedDriveToken,
  initDriveAuth,
  listDriveBackupFiles,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadEncryptedBackupToDrive,
  type DriveBackupFileItem,
} from '../core/googleDrive';
import { clearAllLedgerData } from '../core/accounting';
import { COPY } from '../core/i18n';
import { getDeviceKeyBytes } from '../core/storage';
import type { AppLanguage, EncryptedDocument, NibashDatabase } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { Eraser, Eye, FileLock2, HardDriveDownload, ImagePlus, Lock, Trash2, UploadCloud } from 'lucide-react';

interface MoreDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  reducedMotion: boolean;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
}

const DOC_CARD_PALETTES = [
  'card-block-amber',
  'card-block-teal',
  'card-block-plum',
  'card-block-coral',
  'card-block-emerald',
  'card-block-indigo',
] as const;

export const MoreDesk: React.FC<MoreDeskProps> = ({
  db,
  lang,
  reducedMotion,
  onUpdateDb,
}) => {
  const t = COPY[lang];

  // Local Backup & Restore state
  const [backupPassword, setBackupPassword] = useState('');
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupErr, setBackupErr] = useState<string | null>(null);

  const [stagedEnvelope, setStagedEnvelope] = useState<EncryptedBackupEnvelope | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);

  // Google Drive state
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(getCachedDriveToken());
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileItem[]>([]);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveStatus, setDriveStatus] = useState<string | null>(null);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [confirmDeleteDriveFile, setConfirmDeleteDriveFile] = useState<DriveBackupFileItem | null>(
    null,
  );

  // Encrypted Document Vault state
  const [docEntityId, setDocEntityId] = useState(db.tenants[0]?.id ?? db.properties[0]?.id ?? '');
  const [docCategory, setDocCategory] = useState<EncryptedDocument['category']>('agreement');
  const [docPreviewUrl, setDocPreviewUrl] = useState<{ url: string; mime: string; name: string } | null>(
    null,
  );
  const [docStatus, setDocStatus] = useState<string | null>(null);

  // App PIN Lock & Reset state
  const [pinInput, setPinInput] = useState('');
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [confirmResetLedger, setConfirmResetLedger] = useState(false);
  const [resetDoneMsg, setResetDoneMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user, tok) => {
        setDriveUser(user);
        setDriveToken(tok);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setDriveFiles([]);
      },
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    return () => {
      if (docPreviewUrl) {
        URL.revokeObjectURL(docPreviewUrl.url);
      }
    };
  }, [docPreviewUrl]);

  const buildBackupSummary = (): EncryptedBackupEnvelope['summary'] => ({
    propertyCount: db.properties.length,
    tenantCount: db.tenants.length,
    chargeCount: db.charges.length,
    paymentCount: db.payments.length,
    loanCount: db.loans.length,
    documentCount: db.documents.filter((d) => !d.deletedAt).length,
  });

  const handleStageLocalBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setRestoreSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as EncryptedBackupEnvelope;
      if (parsed.format !== 'nibash-archive-v1') {
        throw new Error('এই ফাইলটি নিবাস ফ্লো ব্যাকআপ ফরম্যাট নয়');
      }
      setStagedEnvelope(parsed);
    } catch (err) {
      setStagedEnvelope(null);
      setRestoreError(err instanceof Error ? err.message : 'ফাইল পড়া যায়নি');
    }
  };

  const refreshDriveList = async (tok: string) => {
    setDriveBusy(true);
    setDriveError(null);
    try {
      const files = await listDriveBackupFiles(tok);
      setDriveFiles(files);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'ড্রাইভ তালিকা আনা যায়নি');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleGoogleDriveSignIn = async () => {
    setDriveBusy(true);
    setDriveError(null);
    try {
      const res = await signInWithGoogleDrive();
      setDriveUser(res.user);
      setDriveToken(res.accessToken);
      await refreshDriveList(res.accessToken);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Google সাইন-ইন সম্পন্ন হয়নি');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleUploadEncryptedToDrive = async () => {
    if (!driveToken) return;
    if (backupPassword.length < 6) {
      setDriveError('ড্রাইভে পাঠাতে আগে কমপক্ষে 6 অক্ষরের ব্যাকআপ পাসওয়ার্ড দিন');
      return;
    }
    setDriveBusy(true);
    setDriveError(null);
    setDriveStatus(null);
    try {
      const envelope = await encryptBackupWithPassword(
        JSON.stringify(db),
        backupPassword,
        buildBackupSummary(),
      );
      const filename = `nibashflow-backup-${todayIsoDhaka()}.nibash`;
      await uploadEncryptedBackupToDrive(driveToken, filename, envelope);
      const nextDb: NibashDatabase = {
        ...db,
        owner: { ...db.owner, lastBackupAt: todayIsoDhaka() },
      };
      await onUpdateDb(nextDb);
      setDriveStatus(`এনক্রিপ্টেড ব্যাকআপ "${filename}" গুগল ড্রাইভে সংরক্ষিত হয়েছে।`);
      await refreshDriveList(driveToken);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'ড্রাইভ আপলোড ব্যর্থ হয়েছে');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleStageFromDrive = async (file: DriveBackupFileItem) => {
    if (!driveToken) return;
    setDriveBusy(true);
    setDriveError(null);
    setRestoreError(null);
    setRestoreSuccess(null);
    try {
      const env = await downloadDriveBackupFile(driveToken, file.id);
      setStagedEnvelope(env);
      setDriveStatus(`"${file.name}" লোড হয়েছে — নিচে পাসওয়ার্ড দিয়ে পুনরুদ্ধার নিশ্চিত করুন।`);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'ফাইল নামানো যায়নি');
    } finally {
      setDriveBusy(false);
    }
  };

  const handleImportDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDocStatus(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const contentHash = await sha256Hex(buf);
      const encrypted = await encryptBytesWithKey(buf, getDeviceKeyBytes());
      const doc: EncryptedDocument = {
        id: `doc_${Date.now().toString(36)}`,
        ownerId: db.owner.id,
        entityType: 'tenant',
        entityId: docEntityId || db.owner.id,
        category: docCategory,
        displayName: file.name.replace(/[^\w.\-\u0980-\u09FF ]/g, '_'),
        mimeType: file.type || 'application/octet-stream',
        fileSizeBytes: buf.byteLength,
        ivBase64: encrypted.ivBase64,
        ciphertextBase64: encrypted.ciphertextBase64,
        contentHash,
        createdAt: new Date().toISOString(),
      };
      await onUpdateDb({
        ...db,
        documents: [doc, ...db.documents],
      });
      setDocStatus(
        lang === 'bn'
          ? `"${doc.displayName}" এনক্রিপ্টেড ভল্টে সংরক্ষিত হয়েছে। আসল ফাইল মুছলেও এটি নিরাপদ থাকবে।`
          : `"${doc.displayName}" encrypted and stored privately.`,
      );
    } catch {
      setDocStatus(lang === 'bn' ? 'নথি এনক্রিপ্ট করা যায়নি' : 'Could not encrypt document');
    }
  };

  const handlePreviewDoc = async (doc: EncryptedDocument) => {
    try {
      const plainBytes = await decryptBytesWithKey(
        doc.ivBase64,
        doc.ciphertextBase64,
        getDeviceKeyBytes(),
      );
      const blob = new Blob([plainBytes.slice().buffer], { type: doc.mimeType });
      const url = URL.createObjectURL(blob);
      if (docPreviewUrl) URL.revokeObjectURL(docPreviewUrl.url);
      setDocPreviewUrl({ url, mime: doc.mimeType, name: doc.displayName });
    } catch {
      setDocStatus(lang === 'bn' ? 'নথি ডিক্রিপ্ট করা যায়নি' : 'Failed to decrypt document');
    }
  };

  const handleUploadBrandLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await onUpdateDb({
          ...db,
          owner: { ...db.owner, logoDataUrl: reader.result },
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const activeDocs = db.documents.filter((d) => !d.deletedAt);

  return (
    <div className="space-y-8" data-testid="more-desk">
      {/* 1. Heavy Local Backup & Restore Card */}
      <section className="card-block-teal rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#234C46]">
              {lang === 'bn' ? 'ভারী সুরক্ষিত কার্ড' : 'Heavy Locked Card'}
            </p>
            <h2 className="text-2xl font-bold text-[#153833] mt-1">
              {lang === 'bn' ? 'পাসওয়ার্ড ব্যাকআপ ও পুনরুদ্ধার' : 'Encrypted Backup & Restore'}
            </h2>
          </div>
          <p className="text-sm text-[#2D4A45]">
            {lang === 'bn' ? 'শেষ ব্যাকআপ: ' : 'Last backup: '}
            <span className="font-semibold text-[#153833]">
              {db.owner.lastBackupAt
                ? formatDateBn(db.owner.lastBackupAt, lang)
                : lang === 'bn'
                  ? 'এখনও করা হয়নি'
                  : 'Never'}
            </span>
          </p>
        </div>

        {/* Ordinary Bengali warning printed on the card */}
        <div className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/25 p-4 space-y-1.5 text-sm text-[#252A28]">
          <p>{t.hints.backupWarning}</p>
          <p className="font-semibold">{t.hints.forgotPasswordWarning}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label htmlFor="backup-pw" className="block text-sm font-medium text-[#153833] mb-1">
              {lang === 'bn' ? 'ব্যাকআপ পাসওয়ার্ড (কমপক্ষে 6 অক্ষর)' : 'Backup Password (min 6 chars)'}
            </label>
            <input
              id="backup-pw"
              type="password"
              value={backupPassword}
              onChange={(e) => {
                setBackupPassword(e.target.value);
                setBackupErr(null);
              }}
              placeholder="••••••"
              className="w-full min-h-[48px] px-4 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-[#153833] mb-1">
              {lang === 'bn' ? 'ফাইল থেকে পুনরুদ্ধার (.nibash)' : 'Load Backup File (.nibash)'}
            </label>
            <label className="min-h-[48px] px-4 rounded-xl bg-[#FAF4E6] border border-[#234C46] text-[#234C46] font-semibold flex items-center justify-center gap-2 cursor-pointer hover:bg-[#EFE2C6]">
              <HardDriveDownload className="w-4 h-4" />
              <span>{lang === 'bn' ? 'ব্যাকআপ ফাইল বাছুন' : 'Choose .nibash file'}</span>
              <input
                type="file"
                accept=".nibash,application/json"
                onChange={handleStageLocalBackupFile}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <DeliberateDropDeck
          testId="backup-save-deck"
          sentence={
            lang === 'bn'
              ? 'পাসওয়ার্ড দিয়ে এনক্রিপ্টেড ব্যাকআপ ফাইল তৈরি করতে কার্ডটি ঘরে রাখুন।'
              : 'Place the heavy backup card in the zone to export an encrypted archive.'
          }
          cardTitle={lang === 'bn' ? 'হিসাবখাতা ব্যাকআপ' : 'Ledger Backup'}
          cardSubtitle={`${db.properties.length} ${t.desks.buildings} · ${db.tenants.length} ${t.desks.tenants}`}
          zoneLabel={t.actions.backupDropZone}
          missedMessage={t.hints.missedDrop}
          waitingMessage={t.hints.saving}
          keyboardButtonLabel={t.actions.backupDropZone}
          reducedMotion={reducedMotion}
          disabled={backupPassword.length < 6}
          disabledReason={
            lang === 'bn' ? 'কমপক্ষে 6 অক্ষরের পাসওয়ার্ড লিখুন' : 'Enter at least 6 characters'
          }
          onCommit={async () => {
            setBackupErr(null);
            setBackupMsg(null);
            try {
              const env = await encryptBackupWithPassword(
                JSON.stringify(db),
                backupPassword,
                buildBackupSummary(),
              );
              const blob = new Blob([JSON.stringify(env, null, 2)], {
                type: 'application/json',
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `nibashflow-backup-${todayIsoDhaka()}.nibash`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 4000);

              await onUpdateDb({
                ...db,
                owner: { ...db.owner, lastBackupAt: todayIsoDhaka() },
              });
              setBackupMsg(
                lang === 'bn'
                  ? 'পাসওয়ার্ড-সুরক্ষিত ব্যাকআপ ফাইল ডাউনলোড হয়েছে।'
                  : 'Password-encrypted backup downloaded.',
              );
            } catch (err) {
              setBackupErr(err instanceof Error ? err.message : 'ব্যাকআপ ব্যর্থ হয়েছে');
            }
          }}
        />

        {backupMsg && <p className="text-sm font-semibold text-[#144732]">{backupMsg}</p>}
        {backupErr && <p className="text-sm font-semibold text-[#6A2617]">{backupErr}</p>}

        {/* Staged Restore: Shows counts FIRST, then requires deliberate drop onto Replace */}
        {stagedEnvelope && (
          <div
            data-testid="restore-preview-card"
            className="card-block-amber rounded-2xl p-5 space-y-4"
          >
            <h3 className="text-lg font-bold text-[#2E2005]">
              {lang === 'bn' ? 'ব্যাকআপের ভেতরের হিসাব সংখ্যা' : 'Backup Contents Preview'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              <div className="p-3 rounded-xl bg-[#FAF4E6]">
                <span className="text-[#525B57]">{t.desks.buildings}: </span>
                <strong className="tabular-nums">{stagedEnvelope.summary.propertyCount}</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF4E6]">
                <span className="text-[#525B57]">{t.desks.tenants}: </span>
                <strong className="tabular-nums">{stagedEnvelope.summary.tenantCount}</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF4E6]">
                <span className="text-[#525B57]">{t.moneyWords.pawna}: </span>
                <strong className="tabular-nums">{stagedEnvelope.summary.chargeCount}</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF4E6]">
                <span className="text-[#525B57]">{t.moneyWords.joma}: </span>
                <strong className="tabular-nums">{stagedEnvelope.summary.paymentCount}</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF4E6]">
                <span className="text-[#525B57]">{t.desks.loans}: </span>
                <strong className="tabular-nums">{stagedEnvelope.summary.loanCount}</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF4E6]">
                <span className="text-[#525B57]">{lang === 'bn' ? 'নথি' : 'Docs'}: </span>
                <strong className="tabular-nums">{stagedEnvelope.summary.documentCount}</strong>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-1">
                {lang === 'bn' ? 'এই ব্যাকআপের পাসওয়ার্ড দিন' : 'Enter Backup Password'}
              </label>
              <input
                type="password"
                value={restorePassword}
                onChange={(e) => {
                  setRestorePassword(e.target.value);
                  setRestoreError(null);
                }}
                placeholder="••••••"
                className="w-full max-w-sm min-h-[48px] px-4 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
              />
            </div>

            <DeliberateDropDeck
              testId="restore-replace-deck"
              sentence={
                lang === 'bn'
                  ? 'নিশ্চিত হয়ে বদলালে বর্তমান ডিভাইসের হিসাব বদলে ব্যাকআপের হিসাব বসবে। পাসওয়ার্ড ভুল হলে আগের ডেটা অক্ষত থাকবে।'
                  : 'Replacing overwrites current local ledger with this backup. Wrong password keeps current data intact.'
              }
              cardTitle={t.actions.restoreDropZone}
              cardSubtitle={`${stagedEnvelope.summary.tenantCount} ${t.desks.tenants} · ${stagedEnvelope.summary.paymentCount} ${t.moneyWords.joma}`}
              zoneLabel={t.actions.confirmReplace}
              missedMessage={t.hints.missedDrop}
              waitingMessage={t.hints.saving}
              keyboardButtonLabel={t.actions.confirmReplace}
              reducedMotion={reducedMotion}
              disabled={!restorePassword}
              disabledReason={lang === 'bn' ? 'পাসওয়ার্ড দিন' : 'Enter password'}
              onCommit={async () => {
                setRestoreError(null);
                const plainJson = await decryptBackupWithPassword(stagedEnvelope, restorePassword);
                const parsedDb = JSON.parse(plainJson) as NibashDatabase;
                if (parsedDb.schemaVersion !== 1 || !Array.isArray(parsedDb.properties)) {
                  throw new Error('ব্যাকআপ ডেটার গঠন সঠিক নয়');
                }
                await onUpdateDb(parsedDb);
                setStagedEnvelope(null);
                setRestorePassword('');
                setRestoreSuccess(
                  lang === 'bn' ? 'ব্যাকআপ থেকে সব হিসাব সফলভাবে ফিরে এসেছে।' : 'Backup restored successfully.',
                );
              }}
            />
            {restoreError && <p className="text-sm font-semibold text-[#6A2617]">{restoreError}</p>}
          </div>
        )}
        {restoreSuccess && <p className="text-sm font-semibold text-[#144732]">{restoreSuccess}</p>}
      </section>

      {/* 2. Google Drive Encrypted Backup Card */}
      <section className="card-block-indigo rounded-3xl p-6 sm:p-8 space-y-5" data-testid="google-drive-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#172347]">
              {lang === 'bn' ? 'গুগল ড্রাইভে এনক্রিপ্টেড ব্যাকআপ' : 'Google Drive Encrypted Backup'}
            </h2>
            <p className="text-sm text-[#2F4580] mt-1">
              {lang === 'bn'
                ? 'ড্রাইভে শুধু পাসওয়ার্ড-লক করা .nibash ফাইল যাবে — কোনো খোলা হিসাব বা NID নয়।'
                : 'Only your password-encrypted .nibash archive is stored in Google Drive.'}
            </p>
          </div>

          {!driveToken ? (
            <button
              type="button"
              onClick={handleGoogleDriveSignIn}
              disabled={driveBusy}
              data-testid="google-signin-btn"
              className="min-h-[48px] inline-flex items-center gap-3 px-5 py-2.5 rounded-xl bg-[#FAF4E6] border border-[#747775] text-[#1F1F1F] font-medium hover:bg-[#EFE2C6] shadow-sm cursor-pointer"
            >
              <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>Sign in with Google</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-[#172347] font-medium">
                {driveUser?.email ?? 'Google Drive সংযুক্ত'}
              </span>
              <button
                type="button"
                onClick={handleUploadEncryptedToDrive}
                disabled={driveBusy}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#234C46] text-white text-sm font-semibold cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>{lang === 'bn' ? 'ড্রাইভে ব্যাকআপ রাখুন' : 'Upload to Drive'}</span>
              </button>
              <button
                type="button"
                onClick={() => signOutGoogleDrive()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#252A28]/25 text-sm font-medium cursor-pointer"
              >
                {lang === 'bn' ? 'সংযোগ বিচ্ছিন্ন' : 'Sign out'}
              </button>
            </div>
          )}
        </div>

        {driveStatus && <p className="text-sm font-semibold text-[#144732]">{driveStatus}</p>}
        {driveError && <p className="text-sm font-semibold text-[#6A2617]">{driveError}</p>}

        {driveToken && driveFiles.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {driveFiles.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/20 p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#252A28] truncate">{f.name}</p>
                  <p className="text-xs text-[#525B57]">
                    {f.modifiedTime ? formatDateBn(f.modifiedTime.slice(0, 10), lang) : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStageFromDrive(f)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#234C46] text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'bn' ? 'পুনরুদ্ধার' : 'Stage'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${f.name}`}
                    onClick={() => setConfirmDeleteDriveFile(f)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#252A28]/20 text-[#252A28] hover:bg-[#EFE2C6] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Mandatory explicit confirmation dialog before mutating/deleting Drive file */}
        {confirmDeleteDriveFile && (
          <div
            role="dialog"
            aria-modal="true"
            className="card-block-coral rounded-2xl p-5 space-y-3"
          >
            <p className="text-base font-bold text-[#4C190E]">
              {lang === 'bn'
                ? `আপনি কি নিশ্চিতভাবে গুগল ড্রাইভ থেকে "${confirmDeleteDriveFile.name}" ফাইলটি মুছে ফেলতে চান?`
                : `Delete "${confirmDeleteDriveFile.name}" from Google Drive?`}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={async () => {
                  if (!driveToken) return;
                  setDriveBusy(true);
                  try {
                    await deleteDriveBackupFile(driveToken, confirmDeleteDriveFile.id);
                    setConfirmDeleteDriveFile(null);
                    await refreshDriveList(driveToken);
                  } catch (err) {
                    setDriveError(err instanceof Error ? err.message : 'মুছা যায়নি');
                  } finally {
                    setDriveBusy(false);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white text-sm font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteDriveFile(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#252A28]/25 text-sm font-medium cursor-pointer"
              >
                {t.actions.cancel}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 3. Encrypted Document Vault (Colorful Staggered Photo/Doc Cards) */}
      <section className="card-block-amber rounded-3xl p-6 sm:p-8 space-y-5" data-testid="document-vault-section">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#2E2005]">
              {lang === 'bn' ? 'এনক্রিপ্টেড নথিপত্র ও ফটোকার্ড' : 'Encrypted Documents & Photocards'}
            </h2>
            <p className="text-sm text-[#5C410C] mt-1">
              {lang === 'bn'
                ? 'ছবি বা PDF এখানে AES-256-GCM দিয়ে এনক্রিপ্টেড হয়ে থাকে — ফোনের গ্যালারি থেকে মুছলেও এখানে থাকবে।'
                : 'Files are AES-256-GCM encrypted in app-private storage.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-sm font-medium text-[#2E2005] mb-1">
              {lang === 'bn' ? 'কার নথি' : 'Related Person'}
            </label>
            <select
              value={docEntityId}
              onChange={(e) => setDocEntityId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              {db.tenants.map((ten) => (
                <option key={ten.id} value={ten.id}>
                  {ten.fullName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-[#2E2005] mb-1">
              {lang === 'bn' ? 'নথির ধরন' : 'Category'}
            </label>
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value as EncryptedDocument['category'])}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              <option value="agreement">{lang === 'bn' ? 'ভাড়ার চুক্তিপত্র' : 'Agreement'}</option>
              <option value="nid">{lang === 'bn' ? 'পরিচয়পত্র (সুরক্ষিত)' : 'ID Copy'}</option>
              <option value="receipt">{lang === 'bn' ? 'রসিদ' : 'Receipt'}</option>
              <option value="other">{lang === 'bn' ? 'অন্যান্য' : 'Other'}</option>
            </select>
          </div>
          <label className="min-h-[48px] px-4 rounded-xl bg-[#234C46] text-white font-semibold flex items-center justify-center gap-2 cursor-pointer hover:bg-[#1B3C37]">
            <FileLock2 className="w-4 h-4" />
            <span>{lang === 'bn' ? 'নথি / ফটোকার্ড রাখুন' : 'Import & Encrypt File'}</span>
            <input type="file" accept="image/*,application/pdf" onChange={handleImportDocument} className="sr-only" />
          </label>
        </div>

        {docStatus && <p className="text-sm font-semibold text-[#144732]">{docStatus}</p>}

        {activeDocs.length > 0 && (
          <div className="desk-mat-25d rounded-3xl p-4 sm:p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {activeDocs.map((doc, idx) => {
                const ten = db.tenants.find((x) => x.id === doc.entityId);
                const docPalette = DOC_CARD_PALETTES[idx % DOC_CARD_PALETTES.length];
                const staggerCls = !reducedMotion
                  ? idx % 2 === 0
                    ? 'sm:-translate-x-2 sm:-rotate-1'
                    : 'sm:translate-x-2 sm:rotate-1'
                  : '';
                return (
                  <div
                    key={doc.id}
                    data-testid={`doc-card-${doc.id}`}
                    className={`${docPalette} ${staggerCls} rounded-2xl p-4 space-y-2 text-center transition-transform hover:scale-[1.02]`}
                  >
                    <p className="text-xs font-semibold text-[#3F4643]">
                      {ten?.fullName ?? (lang === 'bn' ? 'ব্যক্তিগত নথি' : 'Document')}
                    </p>
                    <p className="text-sm font-bold text-[#252A28] truncate">{doc.displayName}</p>
                    <div className="flex justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handlePreviewDoc(doc)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs font-semibold text-[#234C46] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'দেখুন' : 'Preview'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateDb({
                            ...db,
                            documents: db.documents.map((d) =>
                              d.id === doc.id ? { ...d, deletedAt: new Date().toISOString() } : d,
                            ),
                          });
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#FAF4E6]/80 border border-[#252A28]/20 text-xs text-[#252A28] cursor-pointer"
                      >
                        {lang === 'bn' ? 'সরান' : 'Remove'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {docPreviewUrl && (
          <div className="card-physical-lifted rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">{docPreviewUrl.name}</p>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(docPreviewUrl.url);
                  setDocPreviewUrl(null);
                }}
                className="min-h-[40px] px-3 py-1 rounded-xl bg-[#FAF4E6] border border-[#234C46]/30 text-sm cursor-pointer"
              >
                {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
              </button>
            </div>
            {docPreviewUrl.mime.startsWith('image/') ? (
              <img
                src={docPreviewUrl.url}
                alt={docPreviewUrl.name}
                className="max-h-80 rounded-xl object-contain"
              />
            ) : (
              <a
                href={docPreviewUrl.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-[#234C46] underline font-semibold"
              >
                {lang === 'bn' ? 'PDF খুলুন' : 'Open PDF'}
              </a>
            )}
          </div>
        )}
      </section>

      {/* 4. Settings Card: Brand Logo, Language, Reduced Motion, Optional App PIN */}
      <section className="card-block-plum rounded-3xl p-6 sm:p-8 space-y-5">
        <h2 className="text-xl font-bold text-[#2E1A47]">
          {lang === 'bn' ? 'সেটিংস, নিজস্ব লোগো ও সহজ ব্যবহার' : 'Preferences, Logo & App Lock'}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Custom Brand Logo Slot */}
          <div className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/15 p-4 space-y-3">
            <p className="text-sm font-semibold text-[#252A28] flex items-center gap-2">
              <ImagePlus className="w-4 h-4 text-[#234C46]" />
              <span>{lang === 'bn' ? 'প্রতিষ্ঠানের লোগো' : 'Brand Logo'}</span>
            </p>
            <div className="flex items-center gap-3">
              {db.owner.logoDataUrl ? (
                <img
                  src={db.owner.logoDataUrl}
                  alt="Logo"
                  className="w-11 h-11 rounded-xl object-cover border border-[#234C46]/25"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl border border-dashed border-[#234C46]/40 flex items-center justify-center text-[11px] text-[#525B57]">
                  {lang === 'bn' ? 'লোগো' : 'Logo'}
                </div>
              )}
              <div className="flex flex-col gap-1.5 flex-1">
                <label className="min-h-[38px] px-3 rounded-xl bg-[#234C46] text-white text-xs font-semibold flex items-center justify-center cursor-pointer">
                  <span>{lang === 'bn' ? 'লোগো দিন' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadBrandLogo}
                    className="sr-only"
                  />
                </label>
                {db.owner.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDb({ ...db, owner: { ...db.owner, logoDataUrl: undefined } })
                    }
                    className="text-xs underline text-[#525B57] cursor-pointer"
                  >
                    {lang === 'bn' ? 'লোগো সরান' : 'Clear logo'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Language Switch */}
          <div className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/15 p-4 space-y-3">
            <p className="text-sm font-semibold text-[#252A28]">
              {lang === 'bn' ? 'ভাষা (Language)' : 'Language'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                data-testid="lang-bn-btn"
                onClick={() =>
                  onUpdateDb({ ...db, owner: { ...db.owner, preferredLanguage: 'bn' } })
                }
                className={`flex-1 min-h-[44px] rounded-xl font-semibold text-sm cursor-pointer ${
                  lang === 'bn'
                    ? 'bg-[#234C46] text-white'
                    : 'bg-[#EFE2C6] border border-[#234C46]/20 text-[#252A28]'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                data-testid="lang-en-btn"
                onClick={() =>
                  onUpdateDb({ ...db, owner: { ...db.owner, preferredLanguage: 'en' } })
                }
                className={`flex-1 min-h-[44px] rounded-xl font-semibold text-sm cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#234C46] text-white'
                    : 'bg-[#EFE2C6] border border-[#234C46]/20 text-[#252A28]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* Reduced Motion Mode */}
          <div className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/15 p-4 space-y-3">
            <p className="text-sm font-semibold text-[#252A28]">
              {lang === 'bn' ? 'কার্ড নড়াচড়া (অ্যানিমেশন)' : 'Card Physics Motion'}
            </p>
            <button
              type="button"
              data-testid="toggle-reduced-motion-btn"
              onClick={() =>
                onUpdateDb({
                  ...db,
                  owner: { ...db.owner, reducedMotion: !db.owner.reducedMotion },
                })
              }
              className={`w-full min-h-[44px] px-4 rounded-xl font-semibold text-sm cursor-pointer ${
                reducedMotion
                  ? 'bg-[#234C46] text-white'
                  : 'bg-[#EFE2C6] border border-[#234C46]/25 text-[#252A28]'
              }`}
            >
              {reducedMotion
                ? lang === 'bn'
                  ? 'অ্যানিমেশন বন্ধ আছে (শান্ত ডেস্ক)'
                  : 'Reduced Motion: ON'
                : lang === 'bn'
                  ? 'অ্যানিমেশন চালু আছে (বন্ধ করতে চাপুন)'
                  : 'Card Physics: ON'}
            </button>
          </div>

          {/* Optional PIN Lock */}
          <div className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/15 p-4 space-y-3">
            <p className="text-sm font-semibold text-[#252A28] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#234C46]" />
              <span>{lang === 'bn' ? 'ঐচ্ছিক পিন লক' : 'Optional PIN Lock'}</span>
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="4-6 digit PIN"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FFFBF2] tabular-nums"
              />
              <button
                type="button"
                onClick={async () => {
                  if (pinInput.length < 4) return;
                  const h = await hashPin(pinInput, db.owner.id);
                  await onUpdateDb({ ...db, owner: { ...db.owner, pinHash: h } });
                  setPinInput('');
                  setPinStatus(lang === 'bn' ? 'পিন লক চালু হয়েছে' : 'PIN enabled');
                }}
                className="min-h-[44px] px-3 rounded-xl bg-[#234C46] text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                {lang === 'bn' ? 'সেট' : 'Set'}
              </button>
            </div>
            {db.owner.pinHash && (
              <button
                type="button"
                onClick={async () => {
                  await onUpdateDb({ ...db, owner: { ...db.owner, pinHash: undefined } });
                  setPinStatus(lang === 'bn' ? 'পিন লক বন্ধ করা হয়েছে' : 'PIN cleared');
                }}
                className="text-xs underline text-[#525B57] cursor-pointer"
              >
                {lang === 'bn' ? 'পিন লক বাদ দিন' : 'Remove PIN'}
              </button>
            )}
            {pinStatus && <p className="text-xs font-semibold text-[#234C46]">{pinStatus}</p>}
          </div>
        </div>

        <p className="text-xs text-[#432B66]">{t.hints.offlinePrivateNote}</p>
      </section>

      {/* 5. Start Empty / Wipe All Ledger Data Card */}
      <section
        className="card-block-coral rounded-3xl p-6 sm:p-8 space-y-4"
        data-testid="more-reset-ledger-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#4C190E]">
              {lang === 'bn'
                ? 'সব তথ্য মুছে খালি খাতা শুরু করুন'
                : 'Clear All Data & Start Empty Ledger'}
            </h2>
            <p className="text-sm text-[#6A2617] mt-1">
              {lang === 'bn'
                ? 'উদাহরণ বা বর্তমান সব বাড়ি, ইউনিট, মানুষ, পাওনা, জমা, খরচ ও লোন মুছে শূন্য (৳0) থেকে নিজের হিসাব শুরু করুন। লোগো, ভাষা ও পিন লক অক্ষত থাকবে।'
                : 'Wipes all properties, units, people, charges, payments, expenses, and loans so you can start completely fresh.'}
            </p>
          </div>

          {!confirmResetLedger && (
            <button
              type="button"
              data-testid="more-clear-all-btn"
              onClick={() => {
                setConfirmResetLedger(true);
                setResetDoneMsg(null);
              }}
              className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#6A2617] text-white text-sm font-semibold hover:bg-[#521C11] cursor-pointer"
            >
              <Eraser className="w-4 h-4" />
              <span>{lang === 'bn' ? 'সব তথ্য মুছে খালি করুন' : 'Clear All Data'}</span>
            </button>
          )}
        </div>

        {confirmResetLedger && (
          <div className="rounded-2xl bg-[#FAF4E6] border border-[#6A2617]/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-bold text-[#4C190E]">
              {lang === 'bn'
                ? 'আপনি কি নিশ্চিত? মুছে ফেললে বর্তমান সব বাড়ি, ভাড়াটিয়া, খরচ ও লোনের তথ্য খালি হয়ে যাবে।'
                : 'Are you sure? All buildings, tenants, payments, expenses, and loans will be erased.'}
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                data-testid="more-confirm-clear-all-btn"
                onClick={async () => {
                  await onUpdateDb(clearAllLedgerData(db));
                  setConfirmResetLedger(false);
                  setResetDoneMsg(
                    lang === 'bn'
                      ? 'সব তথ্য মুছে খাতা খালি করা হয়েছে। এখন শূন্য থেকে নিজের হিসাব যোগ করতে পারেন।'
                      : 'All ledger data cleared. You now have a clean empty slate.',
                  );
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#6A2617] text-white text-sm font-semibold cursor-pointer"
              >
                {lang === 'bn' ? 'হ্যাঁ, সব মুছে শূন্য করুন' : 'Yes, Wipe Everything'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetLedger(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EFE2C6] border border-[#234C46]/25 text-sm font-medium text-[#252A28] cursor-pointer"
              >
                {t.actions.cancel}
              </button>
            </div>
          </div>
        )}

        {resetDoneMsg && <p className="text-sm font-semibold text-[#144732]">{resetDoneMsg}</p>}
      </section>
    </div>
  );
};
