import {
  base64ToBytes,
  decryptBackupWithPassword,
  decryptBytesWithKey,
  encryptBytesWithKey,
  generateRandomKeyBase64,
  type EncryptedBackupEnvelope,
} from './crypto';
import { createEmptyDatabase } from './seed';
import type { NibashDatabase } from './types';

const DEVICE_KEY_STORAGE = 'nibashflow_device_key_v1';
const FALLBACK_VAULT_STORAGE = 'nibashflow_encrypted_vault_v2';
const IDB_NAME = 'nibashflow_encrypted_store';
const IDB_STORE = 'vault';
const IDB_RECORD_KEY = 'primary_ledger_v2';

interface EncryptedPayload {
  ivBase64: string;
  ciphertextBase64: string;
  updatedAt: string;
}

function getOrCreateDeviceKey(): Uint8Array {
  if (typeof window === 'undefined') {
    return base64ToBytes(generateRandomKeyBase64());
  }
  let existing = window.localStorage.getItem(DEVICE_KEY_STORAGE);
  if (!existing) {
    existing = generateRandomKeyBase64();
    window.localStorage.setItem(DEVICE_KEY_STORAGE, existing);
  }
  return base64ToBytes(existing);
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readEncryptedFromIdb(): Promise<EncryptedPayload | null> {
  const idb = await openIdb();
  if (!idb) {
    const raw = window.localStorage.getItem(FALLBACK_VAULT_STORAGE);
    return raw ? (JSON.parse(raw) as EncryptedPayload) : null;
  }
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(IDB_RECORD_KEY);
      getReq.onsuccess = () => resolve((getReq.result as EncryptedPayload) ?? null);
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeEncryptedToIdb(payload: EncryptedPayload): Promise<void> {
  const idb = await openIdb();
  if (!idb) {
    window.localStorage.setItem(FALLBACK_VAULT_STORAGE, JSON.stringify(payload));
    return;
  }
  await new Promise<void>((resolve, reject) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const putReq = store.put(payload, IDB_RECORD_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function loadEncryptedDatabase(): Promise<{
  db: NibashDatabase;
  isFirstRun: boolean;
  corruptionError?: string;
}> {
  const key = getOrCreateDeviceKey();
  const payload = await readEncryptedFromIdb();
  if (!payload) {
    const emptyDb = createEmptyDatabase();
    await saveEncryptedDatabase(emptyDb);
    return { db: emptyDb, isFirstRun: true };
  }
  try {
    const plainBytes = await decryptBytesWithKey(
      payload.ivBase64,
      payload.ciphertextBase64,
      key,
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBytes)) as NibashDatabase;
    return { db: parsed, isFirstRun: false };
  } catch (err) {
    // Priority 3: Never silently overwrite existing encrypted data with an empty database.
    return {
      db: createEmptyDatabase(),
      isFirstRun: false,
      corruptionError: err instanceof Error ? err.message : 'Encrypted vault decryption failed',
    };
  }
}

export async function saveEncryptedDatabase(db: NibashDatabase): Promise<void> {
  const key = getOrCreateDeviceKey();
  const bytes = new TextEncoder().encode(JSON.stringify(db));
  const encrypted = await encryptBytesWithKey(bytes, key);
  await writeEncryptedToIdb({
    ...encrypted,
    updatedAt: new Date().toISOString(),
  });
}

export async function restorePortableBackupArchive(
  envelope: EncryptedBackupEnvelope,
  password: string,
  _onProgress?: ((pct: number) => void) | null,
): Promise<{ db: NibashDatabase }> {
  const plainJson = await decryptBackupWithPassword(envelope, password);
  const parsed = JSON.parse(plainJson) as NibashDatabase;
  if (!parsed || !Array.isArray(parsed.properties)) {
    throw new Error('ব্যাকআপ ডেটার গঠন সঠিক নয়');
  }
  await saveEncryptedDatabase(parsed);
  return { db: parsed };
}

export async function unlockAndResetCorruptedVault(): Promise<NibashDatabase> {
  const fresh = createEmptyDatabase();
  await saveEncryptedDatabase(fresh);
  return fresh;
}

export function getDeviceKeyBytes(): Uint8Array {
  return getOrCreateDeviceKey();
}
