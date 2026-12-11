export interface EncryptedBackupEnvelope {
  format: 'nibash-archive-v1';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  createdAt: string;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  plaintextSha256: string;
  summary: {
    propertyCount: number;
    tenantCount: number;
    chargeCount: number;
    paymentCount: number;
    loanCount: number;
    documentCount: number;
  };
}

const PBKDF2_ITERATIONS = 210_000;

function getSubtle(): SubtleCrypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    return globalThis.crypto.subtle;
  }
  throw new Error('WebCrypto API উপলব্ধ নয়');
}

function getRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = getSubtle();
  const digest = await subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKeyFromPassword(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBytesWithKey(
  plaintext: Uint8Array,
  rawKeyBytes: Uint8Array,
): Promise<{ ivBase64: string; ciphertextBase64: string }> {
  const subtle = getSubtle();
  const iv = getRandomBytes(12);
  const key = await subtle.importKey(
    'raw',
    rawKeyBytes as BufferSource,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource,
  );
  return {
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptBytesWithKey(
  ivBase64: string,
  ciphertextBase64: string,
  rawKeyBytes: Uint8Array,
): Promise<Uint8Array> {
  const subtle = getSubtle();
  const iv = base64ToBytes(ivBase64);
  const ciphertext = base64ToBytes(ciphertextBase64);
  const key = await subtle.importKey(
    'raw',
    rawKeyBytes as BufferSource,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  try {
    const decrypted = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
    return new Uint8Array(decrypted);
  } catch {
    throw new Error('ভুল এনক্রিপশন কী বা ডেটা ক্ষতিগ্রস্ত হয়েছে');
  }
}

export async function encryptBackupWithPassword(
  jsonString: string,
  password: string,
  summary: EncryptedBackupEnvelope['summary'],
): Promise<EncryptedBackupEnvelope> {
  if (!password || password.length < 6) {
    throw new Error('কমপক্ষে 6 অক্ষরের পাসওয়ার্ড দিন');
  }
  const subtle = getSubtle();
  const plaintext = new TextEncoder().encode(jsonString);
  const salt = getRandomBytes(16);
  const iv = getRandomBytes(12);
  const key = await deriveAesKeyFromPassword(password, salt, PBKDF2_ITERATIONS);

  const encrypted = await subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext as BufferSource,
  );
  const plaintextSha256 = await sha256Hex(plaintext);

  return {
    format: 'nibash-archive-v1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    createdAt: new Date().toISOString(),
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(encrypted)),
    plaintextSha256,
    summary,
  };
}

export async function decryptBackupWithPassword(
  envelope: EncryptedBackupEnvelope,
  password: string,
): Promise<string> {
  if (envelope?.format !== 'nibash-archive-v1') {
    throw new Error('এই ফাইলটি সঠিক নিবাস ফ্লো ব্যাকআপ নয়');
  }
  const subtle = getSubtle();
  const salt = base64ToBytes(envelope.saltBase64);
  const iv = base64ToBytes(envelope.ivBase64);
  const ciphertext = base64ToBytes(envelope.ciphertextBase64);

  const key = await deriveAesKeyFromPassword(
    password,
    salt,
    envelope.iterations || PBKDF2_ITERATIONS,
  );

  let decrypted: ArrayBuffer;
  try {
    decrypted = await subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('পাসওয়ার্ড ভুল অথবা ব্যাকআপ ফাইলটি ক্ষতিগ্রস্ত');
  }

  const bytes = new Uint8Array(decrypted);
  const actualHash = await sha256Hex(bytes);
  if (actualHash !== envelope.plaintextSha256) {
    throw new Error('ব্যাকআপ ফাইলের অখণ্ডতা যাচাই ব্যর্থ হয়েছে');
  }
  return new TextDecoder().decode(bytes);
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const subtle = getSubtle();
  const enc = new TextEncoder();
  const baseKey = await subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations: 60_000,
      hash: 'SHA-256',
    },
    baseKey,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

export function generateRandomKeyBase64(): string {
  return bytesToBase64(getRandomBytes(32));
}

export function maskNid(rawNid: string): string {
  const digits = rawNid.replace(/\s+/g, '');
  if (digits.length <= 4) return '••••';
  return `${'•'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}
