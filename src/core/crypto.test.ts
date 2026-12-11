import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptBackupWithPassword,
  decryptBytesWithKey,
  encryptBackupWithPassword,
  encryptBytesWithKey,
  generateRandomKeyBase64,
  base64ToBytes,
  maskNid,
} from './crypto';
import { createSeedDatabase } from './seed';

test('Portable backup encrypts with PBKDF2 + AES-256-GCM and fails on wrong password', async () => {
  const db = createSeedDatabase();
  const json = JSON.stringify(db);
  const envelope = await encryptBackupWithPassword(json, 'SecretPass99', {
    propertyCount: db.properties.length,
    tenantCount: db.tenants.length,
    chargeCount: db.charges.length,
    paymentCount: db.payments.length,
    loanCount: db.loans.length,
    documentCount: db.documents.length,
  });

  // Password is never stored inside archive
  assert.equal(JSON.stringify(envelope).includes('SecretPass99'), false);

  const decrypted = await decryptBackupWithPassword(envelope, 'SecretPass99');
  assert.equal(decrypted, json);

  await assert.rejects(
    () => decryptBackupWithPassword(envelope, 'WrongPassword'),
    /পাসওয়ার্ড ভুল/,
  );
});

test('AES-256-GCM document/database key rejects wrong key and masks NID', async () => {
  const key1 = base64ToBytes(generateRandomKeyBase64());
  const key2 = base64ToBytes(generateRandomKeyBase64());
  const payload = new TextEncoder().encode('1992456784821');

  const enc = await encryptBytesWithKey(payload, key1);
  const dec = await decryptBytesWithKey(enc.ivBase64, enc.ciphertextBase64, key1);
  assert.equal(new TextDecoder().decode(dec), '1992456784821');

  await assert.rejects(
    () => decryptBytesWithKey(enc.ivBase64, enc.ciphertextBase64, key2),
    /ভুল এনক্রিপশন কী/,
  );

  assert.equal(maskNid('1992456784821'), '•••••••••4821');
});
