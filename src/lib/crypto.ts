/**
 * Cryptographic utilities using Web Crypto API (AES-256-GCM & SHA-256).
 * Used to encrypt/decrypt sensitive student/parent PII and sign report integrity hashes.
 */

const ENCRYPTION_SALT = 'BintangCendekia-Rapot-2026-AES256GCM';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphraseSeed: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphraseSeed),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(ENCRYPTION_SALT),
      iterations: 120000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function sha256Hex(input: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function encryptSensitiveJson<T>(
  data: T,
  passphraseSeed: string
): Promise<{ encryptedPayload: string; iv: string }> {
  const key = await deriveAesKey(passphraseSeed);
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    encoded
  );
  return {
    encryptedPayload: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(ivBytes),
  };
}

export async function decryptSensitiveJson<T>(
  encryptedPayload: string,
  ivBase64: string,
  passphraseSeed: string
): Promise<T | null> {
  try {
    const key = await deriveAesKey(passphraseSeed);
    const ivBytes = base64ToBytes(ivBase64);
    const cipherBytes = base64ToBytes(encryptedPayload);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      key,
      cipherBytes
    );
    const decoded = new TextDecoder().decode(plainBuffer);
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

export function generateSecureInviteCode(prefix: string): string {
  const randomBytes = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `${prefix}-${hex}`;
}
