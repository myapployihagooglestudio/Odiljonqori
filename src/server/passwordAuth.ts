/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Modern Server-Side Password Hashing & Policy Engine
 *
 * Uses Node.js native cryptographic scrypt (N=16384, r=8, p=1, 64-byte derived key, 16-byte random salt)
 * with constant-time verification (`crypto.timingSafeEqual`).
 * Never logs or returns plaintext passwords or raw hashes to clients.
 */

import crypto from 'crypto';
import { timingSafeStringEqual } from './security';

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS: crypto.ScryptOptions = {
  N: 16384,
  r: 8,
  p: 1,
};

const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;

export function normalizeAdminUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function validateAdminUsername(username: string): { ok: boolean; error?: string } {
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      error: "Foydalanuvchi nomi 3-40 ta lotin harfi, raqam yoki (., _, -) belgisidan iborat bo'lishi kerak.",
    };
  }
  return { ok: true };
}

/**
 * Enforces strong password hygiene on forced first-login rotation and password updates.
 */
export function validateNewStrongPassword(
  newPassword: string,
  options?: { currentPassword?: string; username?: string }
): { ok: boolean; error?: string } {
  if (typeof newPassword !== 'string' || newPassword.length < 10) {
    return {
      ok: false,
      error: "Yangi parol kamida 10 ta belgidan iborat bo'lishi shart.",
    };
  }
  if (newPassword.length > 128) {
    return {
      ok: false,
      error: 'Parol uzunligi 128 belgidan oshmasligi kerak.',
    };
  }
  if (!/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    return {
      ok: false,
      error: "Yangi parolda kamida bitta katta harf, kichik harf va raqam bo'lishi shart.",
    };
  }
  if (options?.currentPassword && newPassword === options.currentPassword) {
    return {
      ok: false,
      error: "Yangi parol dastlabki (joriy) paroldan farq qilishi shart.",
    };
  }
  if (
    options?.username &&
    newPassword.toLowerCase().includes(options.username.toLowerCase())
  ) {
    return {
      ok: false,
      error: "Yangi parol ichida administrator login nomi qatnashmasligi kerak.",
    };
  }
  return { ok: true };
}

/**
 * Hashes a plaintext password using scrypt with a unique 16-byte cryptographic salt.
 * Output format: `scrypt$16384$8$1$<saltHex>$<derivedKeyHex>`
 */
export async function hashPasswordScrypt(plaintext: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(plaintext, salt, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$16384$8$1$${salt}$${derived.toString('hex')}`;
}

/**
 * Verifies a plaintext candidate against a stored scrypt hash in constant time.
 */
export async function verifyPasswordScrypt(
  plaintext: string,
  storedHash: string
): Promise<boolean> {
  if (!plaintext || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];

  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }

  try {
    const derived = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(plaintext, salt, expectedHex.length / 2, { N, r, p }, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    return timingSafeStringEqual(derived.toString('hex'), expectedHex);
  } catch {
    return false;
  }
}

/**
 * Reads optional server-only initial bootstrap credentials from runtime environment / Secret Manager.
 * Never exposed to client bundles and never hardcoded in source code.
 */
export function readEnvBootstrapCredentials(
  env: NodeJS.ProcessEnv = process.env
): { configured: boolean; username: string; password: string } {
  const username = normalizeAdminUsername(env.ADMIN_BOOTSTRAP_USERNAME || '');
  const password = typeof env.ADMIN_BOOTSTRAP_PASSWORD === 'string'
    ? env.ADMIN_BOOTSTRAP_PASSWORD.trim()
    : '';
  if (username && USERNAME_RE.test(username) && password.length >= 8) {
    return { configured: true, username, password };
  }
  return { configured: false, username: '', password: '' };
}
