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
import {
  clearAllLedgerData,
  deleteChargeCascade,
  deleteExpense,
  deleteLoanCascade,
  deletePropertyCascade,
  deleteTenantCascade,
  deleteUnitCascade,
} from '../core/accounting';
import { formatDateBn, formatMonthPeriod, formatTaka, todayIsoDhaka } from '../core/format';
import { COPY } from '../core/i18n';
import { createSeedDatabase } from '../core/seed';
import { getDeviceKeyBytes } from '../core/storage';
import type { AppLanguage, EncryptedDocument, NibashDatabase } from '../core/types';
import { DeliberateDropDeck } from './DeliberateDropDeck';
import { UtilitiesDesk } from './UtilitiesDesk';
import { StaffPayrollDesk } from './StaffPayrollDesk';
import { MaintenanceDesk } from './MaintenanceDesk';
import { ReportsDesk } from './ReportsDesk';
import {
  ArrowLeft,
  BarChart3,
  DatabaseZap,
  Eraser,
  Eye,
  FileLock2,
  HardDriveDownload,
  ImagePlus,
  Lock,
  Trash2,
  UploadCloud,
  Wrench,
  Users as StaffUsers,
  Zap,
} from 'lucide-react';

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

  // Secondary sub-view navigation state
  const [activeSubView, setActiveSubView] = useState<'main' | 'utilities' | 'payroll' | 'maintenance' | 'reports'>('main');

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

  // App PIN Lock & Centralized Delete Center state
  const [pinInput, setPinInput] = useState('');
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [deleteCategory, setDeleteCategory] = useState<
    'properties' | 'units' | 'tenants' | 'charges' | 'expenses' | 'loans' | 'reset'
  >('properties');
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'property' | 'unit' | 'tenant' | 'charge' | 'expense' | 'loan' | 'reset_all' | 'load_sample';
    id?: string;
    label: string;
  } | null>(null);
  const [centerNotice, setCenterNotice] = useState<string | null>(null);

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

  if (activeSubView === 'utilities') {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setActiveSubView('main')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'bn' ? 'অন্যান্য মেনুতে ফেরত' : 'Back to More'}</span>
        </button>
        <UtilitiesDesk db={db} lang={lang} onUpdateDb={onUpdateDb} />
      </div>
    );
  }

  if (activeSubView === 'payroll') {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setActiveSubView('main')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'bn' ? 'অন্যান্য মেনুতে ফেরত' : 'Back to More'}</span>
        </button>
        <StaffPayrollDesk db={db} lang={lang} onUpdateDb={onUpdateDb} />
      </div>
    );
  }

  if (activeSubView === 'maintenance') {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setActiveSubView('main')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'bn' ? 'অন্যান্য মেনুতে ফেরত' : 'Back to More'}</span>
        </button>
        <MaintenanceDesk db={db} lang={lang} onUpdateDb={onUpdateDb} />
      </div>
    );
  }

  if (activeSubView === 'reports') {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setActiveSubView('main')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold inline-flex items-center gap-2 cursor-pointer shadow-md"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{lang === 'bn' ? 'অন্যান্য মেনুতে ফেরত' : 'Back to More'}</span>
        </button>
        <ReportsDesk db={db} lang={lang} />
      </div>
    );
  }

  return (
    <div className="space-y-8" data-testid="more-desk">
      {/* 0. Secondary Services Hub */}
      <section className="glass-plate-ios p-5 sm:p-7 space-y-4">
        <div className="title-plaque-25d px-4 py-2">
          <h2 className="text-xl font-bold text-[#153833]">
            {lang === 'bn' ? 'সেবা ও মডিউলসমূহ' : 'Secondary Modules & Services'}
          </h2>
          <p className="text-xs text-[#525B57] mt-0.5">
            {lang === 'bn' ? 'ইউটিলিটি, পে-রোল, মেরামত এবং রিপোর্ট সরাসরি পরিচালনা করুন' : 'Manage utilities, staff payroll, maintenance tasks, and reports.'}
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            data-testid="subview-btn-utilities"
            onClick={() => setActiveSubView('utilities')}
            className="card-block-teal rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-transform hover:scale-[1.03] space-y-2"
          >
            <div className="w-12 h-12 rounded-xl bg-[#234C46]/10 flex items-center justify-center text-[#234C46]">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-[#153833] text-sm sm:text-base">
                {lang === 'bn' ? 'ইউটিলিটি ও বিল' : 'Utilities & Bills'}
              </p>
              <p className="text-[11px] text-[#2D4A45]">
                {lang === 'bn' ? 'মিটার ও খরচ ভাগ' : 'Meters & Splits'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="subview-btn-payroll"
            onClick={() => setActiveSubView('payroll')}
            className="card-block-indigo rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-transform hover:scale-[1.03] space-y-2"
          >
            <div className="w-12 h-12 rounded-xl bg-[#334A86]/10 flex items-center justify-center text-[#334A86]">
              <StaffUsers className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-[#1D2C54] text-sm sm:text-base">
                {lang === 'bn' ? 'স্টাফ ও বেতন' : 'Staff & Payroll'}
              </p>
              <p className="text-[11px] text-[#2F4580]">
                {lang === 'bn' ? 'বেতন ও অগ্রিম' : 'Salary & Advances'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="subview-btn-maintenance"
            onClick={() => setActiveSubView('maintenance')}
            className="card-block-amber rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-transform hover:scale-[1.03] space-y-2"
          >
            <div className="w-12 h-12 rounded-xl bg-[#9A6C16]/10 flex items-center justify-center text-[#9A6C16]">
              <Wrench className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-[#2E2005] text-sm sm:text-base">
                {lang === 'bn' ? 'মেরামত কাজ' : 'Maintenance'}
              </p>
              <p className="text-[11px] text-[#5C410C]">
                {lang === 'bn' ? 'রক্ষণাবেক্ষণ হিসাব' : 'Repairs & Tasks'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="subview-btn-reports"
            onClick={() => setActiveSubView('reports')}
            className="card-block-emerald rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition-transform hover:scale-[1.03] space-y-2"
          >
            <div className="w-12 h-12 rounded-xl bg-[#195C41]/10 flex items-center justify-center text-[#195C41]">
              <BarChart3 className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold text-[#153833] text-sm sm:text-base">
                {lang === 'bn' ? 'হিসাব রিপোর্ট' : 'Reports & Stats'}
              </p>
              <p className="text-[11px] text-[#1B4D3E]">
                {lang === 'bn' ? 'স্টেটমেন্ট ও প্রিন্ট' : 'Statements & Export'}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* 1. Heavy Local Backup & Restore Card (Transparent Glass Outer Tray) */}
      <section className="glass-plate-ios p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="title-plaque-25d px-4 py-2.5">
            <p className="text-xs font-semibold text-[#234C46]">
              {lang === 'bn' ? 'ভারী সুরক্ষিত কার্ড' : 'Heavy Locked Card'}
            </p>
            <h2 className="text-xl font-bold text-[#153833] mt-0.5">
              {lang === 'bn' ? 'পাসওয়ার্ড ব্যাকআপ ও পুনরুদ্ধার' : 'Encrypted Backup & Restore'}
            </h2>
          </div>
          <p className="title-plaque-25d px-3.5 py-2 text-xs sm:text-sm text-[#2D4A45]">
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
        <div className="card-block-teal rounded-2xl p-4 space-y-1.5 text-sm text-[#153833]">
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

      {/* 2. Google Drive Encrypted Backup Card (Transparent Glass Outer Tray) */}
      <section className="glass-plate-ios p-5 sm:p-7 space-y-5" data-testid="google-drive-card">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="title-plaque-25d px-4 py-2.5">
            <h2 className="text-xl font-bold text-[#172347]">
              {lang === 'bn' ? 'গুগল ড্রাইভে এনক্রিপ্টেড ব্যাকআপ' : 'Google Drive Encrypted Backup'}
            </h2>
            <p className="text-xs sm:text-sm text-[#2F4580] mt-0.5">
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

      {/* 3. Encrypted Document Vault (Transparent Glass Outer Tray + Colorful Staggered Photocards) */}
      <section className="glass-plate-ios p-5 sm:p-7 space-y-5" data-testid="document-vault-section">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="title-plaque-25d px-4 py-2.5">
            <h2 className="text-xl font-bold text-[#2E2005]">
              {lang === 'bn' ? 'এনক্রিপ্টেড নথিপত্র ও ফটোকার্ড' : 'Encrypted Documents & Photocards'}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C410C] mt-0.5">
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
      <section className="glass-plate-ios p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="title-plaque-25d px-4 py-2 text-xl font-bold text-[#2E1A47]">
            {lang === 'bn' ? 'সেটিংস, নিজস্ব লোগো ও সহজ ব্যবহার' : 'Preferences, Logo & App Lock'}
          </h2>
        </div>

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

        <p className="title-plaque-25d px-4 py-2 text-xs text-[#432B66] inline-block">
          {t.hints.offlinePrivateNote}
        </p>
      </section>

      {/* 5. Centralized Delete, Empty Reset & Smart Testing Control Center */}
      <section
        className="glass-plate-ios p-5 sm:p-7 space-y-5"
        data-testid="central-delete-center"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="title-plaque-25d px-4 py-2.5">
            <h2 className="text-xl font-bold text-[#4C190E]">
              {lang === 'bn'
                ? 'তথ্য মুছুন ও টেস্টিং নিয়ন্ত্রণ কেন্দ্র'
                : 'Delete & Testing Control Center'}
            </h2>
            <p className="text-xs sm:text-sm text-[#6A2617] mt-0.5">
              {lang === 'bn'
                ? 'সব বাড়ি, ইউনিট, মানুষ, পাওনা, খরচ বা লোন এখান থেকে নিশ্চিত করে মুছুন। মূল পেজে ভুল করে ডিলিট হওয়ার ঝুঁকি নেই।'
                : 'Delete buildings, units, tenants, charges, expenses, or loans safely from one place with confirmation.'}
            </p>
          </div>
        </div>

        {/* Smart Testing Controls: Show/Hide Quick Reset in Header + Load Sample for Testing */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="card-block-amber rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-[#2E2005]">
                {lang === 'bn' ? 'উপরের হেডারে দ্রুত রিসেট বাটন' : 'Quick Reset Button in Header'}
              </p>
              <p className="text-xs text-[#5C410C]">
                {lang === 'bn'
                  ? 'টেস্টিং শেষ হলে বন্ধ করে দিলে উপরের "রিসেট" বাটন অদৃশ্য হয়ে যাবে।'
                  : 'Hide the top header Reset button once you finish testing.'}
              </p>
            </div>
            <button
              type="button"
              data-testid="more-toggle-header-reset-btn"
              onClick={() =>
                onUpdateDb({
                  ...db,
                  owner: {
                    ...db.owner,
                    showTestingReset: db.owner.showTestingReset === false ? true : false,
                  },
                })
              }
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                db.owner.showTestingReset !== false
                  ? 'bg-[#234C46] text-white'
                  : 'bg-[#FAF4E6] border border-[#234C46]/30 text-[#252A28]'
              }`}
            >
              {db.owner.showTestingReset !== false
                ? lang === 'bn'
                  ? 'দেখানো হচ্ছে (বন্ধ করতে চাপুন)'
                  : 'Shown (Click to Hide)'
                : lang === 'bn'
                  ? 'লুকানো আছে (চালু করতে চাপুন)'
                  : 'Hidden (Click to Show)'}
            </button>
          </div>

          <div className="card-block-teal rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-[#153833]">
                {lang === 'bn' ? 'টেস্টিংয়ের জন্য নমুনা ডেটা' : 'Sample Data for Testing'}
              </p>
              <p className="text-xs text-[#2D4A45]">
                {lang === 'bn'
                  ? 'হিসাব পরীক্ষা করতে চাইলে নমুনা বাড়ি-ভাড়া লোড করুন, পরে রিসেট করে খালি করতে পারবেন।'
                  : 'Load sample data for quick testing, then reset anytime.'}
              </p>
            </div>
            <button
              type="button"
              data-testid="more-load-sample-btn"
              onClick={() =>
                setPendingDelete({
                  kind: 'load_sample',
                  label: lang === 'bn' ? 'নমুনা হিসাব ডেটা' : 'sample test data',
                })
              }
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#234C46] text-xs font-bold text-[#234C46] hover:bg-[#EFE2C6] cursor-pointer shrink-0"
            >
              <DatabaseZap className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'নমুনা লোড করুন' : 'Load Sample'}</span>
            </button>
          </div>
        </div>

        {/* Category Selector Tabs for Centralized Delete */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'properties', label: `${lang === 'bn' ? 'বাড়ি' : 'Buildings'} (${db.properties.length})` },
              { key: 'units', label: `${lang === 'bn' ? 'ইউনিট' : 'Units'} (${db.units.length})` },
              { key: 'tenants', label: `${lang === 'bn' ? 'মানুষ' : 'Tenants'} (${db.tenants.length})` },
              { key: 'charges', label: `${lang === 'bn' ? 'পাওনা' : 'Charges'} (${db.charges.length})` },
              { key: 'expenses', label: `${lang === 'bn' ? 'খরচ' : 'Expenses'} (${db.expenses.length})` },
              { key: 'loans', label: `${lang === 'bn' ? 'লোন' : 'Loans'} (${db.loans.length})` },
              { key: 'reset', label: lang === 'bn' ? 'সব মুছুন / রিসেট' : 'Clear All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              data-testid={`delete-tab-${tab.key}`}
              onClick={() => {
                setDeleteCategory(tab.key);
                setPendingDelete(null);
                setCenterNotice(null);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                deleteCategory === tab.key
                  ? 'bg-[#6A2617] text-white shadow-sm'
                  : 'bg-[#FAF4E6] border border-[#234C46]/25 text-[#252A28] hover:bg-[#EFE2C6]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Explicit Confirmation Box for ANY Delete or Reset Action */}
        {pendingDelete && (
          <div
            role="dialog"
            aria-modal="true"
            data-testid="central-delete-confirm-box"
            className="card-block-coral rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
          >
            <div>
              <p className="text-base font-bold text-[#4C190E]">
                {pendingDelete.kind === 'load_sample'
                  ? lang === 'bn'
                    ? 'আপনি কি টেস্টিংয়ের জন্য নমুনা বাড়ি-ভাড়ার ডেটা লোড করতে চান?'
                    : 'Load sample data for testing?'
                  : pendingDelete.kind === 'reset_all'
                    ? lang === 'bn'
                      ? 'আপনি কি নিশ্চিতভাবে সম্পূর্ণ খাতা মুছে শূন্য (৳0) করতে চান?'
                      : 'Are you sure you want to wipe the entire ledger to empty?'
                    : lang === 'bn'
                      ? `আপনি কি নিশ্চিতভাবে "${pendingDelete.label}" স্থায়ীভাবে মুছে ফেলতে চান?`
                      : `Permanently delete "${pendingDelete.label}"?`}
              </p>
              <p className="text-xs text-[#6A2617] mt-0.5">
                {pendingDelete.kind === 'load_sample'
                  ? lang === 'bn'
                    ? 'পরে যেকোনো সময় "সব মুছুন / রিসেট" বা উপরের "রিসেট" বাটন দিয়ে খালি করতে পারবেন।'
                    : 'You can reset it back to empty anytime.'
                  : lang === 'bn'
                    ? 'মুছে ফেললে সংশ্লিষ্ট হিসাব থেকেও এটি বাদ যাবে।'
                    : 'This will remove the selected record and update summaries.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                data-testid="central-delete-confirm-yes"
                onClick={async () => {
                  const p = pendingDelete;
                  setPendingDelete(null);
                  if (p.kind === 'property' && p.id) {
                    await onUpdateDb(deletePropertyCascade(db, p.id));
                    setCenterNotice(lang === 'bn' ? `"${p.label}" মুছে ফেলা হয়েছে।` : 'Deleted.');
                  } else if (p.kind === 'unit' && p.id) {
                    await onUpdateDb(deleteUnitCascade(db, p.id));
                    setCenterNotice(lang === 'bn' ? `"${p.label}" মুছে ফেলা হয়েছে।` : 'Deleted.');
                  } else if (p.kind === 'tenant' && p.id) {
                    await onUpdateDb(deleteTenantCascade(db, p.id));
                    setCenterNotice(lang === 'bn' ? `"${p.label}" মুছে ফেলা হয়েছে।` : 'Deleted.');
                  } else if (p.kind === 'charge' && p.id) {
                    await onUpdateDb(deleteChargeCascade(db, p.id));
                    setCenterNotice(lang === 'bn' ? `"${p.label}" মুছে ফেলা হয়েছে।` : 'Deleted.');
                  } else if (p.kind === 'expense' && p.id) {
                    await onUpdateDb(deleteExpense(db, p.id));
                    setCenterNotice(lang === 'bn' ? `"${p.label}" মুছে ফেলা হয়েছে।` : 'Deleted.');
                  } else if (p.kind === 'loan' && p.id) {
                    await onUpdateDb(deleteLoanCascade(db, p.id));
                    setCenterNotice(lang === 'bn' ? `"${p.label}" মুছে ফেলা হয়েছে।` : 'Deleted.');
                  } else if (p.kind === 'reset_all') {
                    await onUpdateDb(clearAllLedgerData(db));
                    setCenterNotice(
                      lang === 'bn'
                        ? 'সব তথ্য মুছে খাতা শূন্য (৳0) করা হয়েছে।'
                        : 'All ledger data wiped clean.',
                    );
                  } else if (p.kind === 'load_sample') {
                    const seeded = createSeedDatabase(db.owner.id);
                    await onUpdateDb({
                      ...seeded,
                      owner: {
                        ...seeded.owner,
                        preferredLanguage: db.owner.preferredLanguage,
                        logoDataUrl: db.owner.logoDataUrl,
                        pinHash: db.owner.pinHash,
                        reducedMotion: db.owner.reducedMotion,
                        showTestingReset: db.owner.showTestingReset,
                      },
                    });
                    setCenterNotice(
                      lang === 'bn'
                        ? 'টেস্টিংয়ের জন্য নমুনা বাড়ি-ভাড়া লোড হয়েছে।'
                        : 'Sample data loaded.',
                    );
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#6A2617] text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                {lang === 'bn' ? 'হ্যাঁ, নিশ্চিত করুন' : 'Yes, Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FAF4E6] border border-[#234C46]/25 text-xs sm:text-sm font-semibold text-[#252A28] cursor-pointer"
              >
                {t.actions.cancel}
              </button>
            </div>
          </div>
        )}

        {centerNotice && (
          <p className="title-plaque-25d px-4 py-2 text-sm font-bold text-[#144732] inline-block">
            {centerNotice}
          </p>
        )}

        {/* Item Lists per Selected Category */}
        <div className="space-y-2.5">
          {deleteCategory === 'properties' &&
            (db.properties.length === 0 ? (
              <p className="card-physical rounded-xl p-4 text-sm text-[#525B57] text-center">
                {t.empty.buildings}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {db.properties.map((prop) => (
                  <div
                    key={prop.id}
                    className="card-physical rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-[#252A28]">{prop.name}</p>
                      <p className="text-xs text-[#525B57]">{prop.area}</p>
                    </div>
                    <button
                      type="button"
                      data-testid={`central-del-prop-${prop.id}`}
                      onClick={() =>
                        setPendingDelete({ kind: 'property', id: prop.id, label: prop.name })
                      }
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-xs font-bold text-[#6A2617] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                    </button>
                  </div>
                ))}
              </div>
            ))}

          {deleteCategory === 'units' &&
            (db.units.length === 0 ? (
              <p className="card-physical rounded-xl p-4 text-sm text-[#525B57] text-center">
                {t.empty.units}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {db.units.map((u) => {
                  const prop = db.properties.find((p) => p.id === u.propertyId);
                  const label = `${prop?.name ?? ''} · ${u.unitCode}`;
                  return (
                    <div
                      key={u.id}
                      className="card-physical rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-[#252A28]">{label}</p>
                        <p className="text-xs text-[#525B57]">{u.floorLabel}</p>
                      </div>
                      <button
                        type="button"
                        data-testid={`central-del-unit-${u.id}`}
                        onClick={() => setPendingDelete({ kind: 'unit', id: u.id, label })}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-xs font-bold text-[#6A2617] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}

          {deleteCategory === 'tenants' &&
            (db.tenants.length === 0 ? (
              <p className="card-physical rounded-xl p-4 text-sm text-[#525B57] text-center">
                {t.empty.tenants}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {db.tenants.map((ten) => (
                  <div
                    key={ten.id}
                    className="card-physical rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-[#252A28]">{ten.fullName}</p>
                      <p className="text-xs text-[#525B57] tabular-nums">{ten.phone}</p>
                    </div>
                    <button
                      type="button"
                      data-testid={`central-del-tenant-${ten.id}`}
                      onClick={() =>
                        setPendingDelete({ kind: 'tenant', id: ten.id, label: ten.fullName })
                      }
                      className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-xs font-bold text-[#6A2617] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                    </button>
                  </div>
                ))}
              </div>
            ))}

          {deleteCategory === 'charges' &&
            (db.charges.length === 0 ? (
              <p className="card-physical rounded-xl p-4 text-sm text-[#525B57] text-center">
                {t.empty.charges}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {db.charges.map((chg) => {
                  const ten = db.tenants.find((x) => x.id === chg.tenantId);
                  const title =
                    chg.chargeType === 'opening_arrears'
                      ? chg.label || t.actions.addOpeningArrears
                      : formatMonthPeriod(chg.periodStart, lang);
                  const label = `${ten?.fullName ?? ''} · ${title} (${formatTaka(chg.amountPaisa)})`;
                  return (
                    <div
                      key={chg.id}
                      className="card-physical rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#252A28] truncate">{ten?.fullName ?? ''}</p>
                        <p className="text-xs text-[#525B57] tabular-nums">
                          {title} · {formatTaka(chg.amountPaisa)}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`central-del-charge-${chg.id}`}
                        onClick={() => setPendingDelete({ kind: 'charge', id: chg.id, label })}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-xs font-bold text-[#6A2617] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}

          {deleteCategory === 'expenses' &&
            (db.expenses.length === 0 ? (
              <p className="card-physical rounded-xl p-4 text-sm text-[#525B57] text-center">
                {lang === 'bn' ? 'কোনো খরচ লেখা নেই।' : 'No expenses recorded.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {db.expenses.map((exp) => {
                  const label = `${exp.payee} (${formatTaka(exp.amountPaisa)})`;
                  return (
                    <div
                      key={exp.id}
                      className="card-physical rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-[#252A28]">{exp.payee}</p>
                        <p className="text-xs text-[#525B57] tabular-nums">
                          {exp.category} · {formatTaka(exp.amountPaisa)}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`central-del-exp-${exp.id}`}
                        onClick={() => setPendingDelete({ kind: 'expense', id: exp.id, label })}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-xs font-bold text-[#6A2617] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}

          {deleteCategory === 'loans' &&
            (db.loans.length === 0 ? (
              <p className="card-physical rounded-xl p-4 text-sm text-[#525B57] text-center">
                {t.empty.loans}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {db.loans.map((loan) => {
                  const label = `${loan.personName} (${formatTaka(loan.principalPaisa)})`;
                  return (
                    <div
                      key={loan.id}
                      className="card-physical rounded-2xl px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-[#252A28]">{loan.personName}</p>
                        <p className="text-xs text-[#525B57] tabular-nums">
                          {formatTaka(loan.principalPaisa)}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`central-del-loan-${loan.id}`}
                        onClick={() => setPendingDelete({ kind: 'loan', id: loan.id, label })}
                        className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#FCE3DB] border border-[#6A2617]/30 text-xs font-bold text-[#6A2617] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{lang === 'bn' ? 'মুছুন' : 'Delete'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}

          {deleteCategory === 'reset' && (
            <div className="card-block-coral rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-base font-bold text-[#4C190E]">
                  {lang === 'bn'
                    ? 'পুরো হিসাবখাতা মুছে নতুন খালি খাতা শুরু করুন'
                    : 'Reset & Empty Entire Ledger'}
                </p>
                <p className="text-xs text-[#6A2617] mt-0.5">
                  {lang === 'bn'
                    ? 'সব বাড়ি, ইউনিট, মানুষ, ভাড়া, খরচ ও লোন মুছে যাবে; লোগো ও পিন লক ঠিক থাকবে।'
                    : 'Clears all records while keeping logo, language, and PIN.'}
                </p>
              </div>
              <button
                type="button"
                data-testid="more-clear-all-btn"
                onClick={() =>
                  setPendingDelete({
                    kind: 'reset_all',
                    label: lang === 'bn' ? 'পুরো হিসাবখাতা' : 'entire ledger',
                  })
                }
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#6A2617] text-white text-sm font-bold cursor-pointer"
              >
                <Eraser className="w-4 h-4" />
                <span>{lang === 'bn' ? 'সব তথ্য মুছে খালি করুন' : 'Clear All Data'}</span>
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
