/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Security Primitives
 * Trusted proxy IP extraction, spoof-resistant rate limiting, CSRF defense,
 * secure HttpOnly/Partitioned cookies, and one-time bootstrap code manager.
 */

import crypto from 'crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'odiljon_admin_session';

export interface TrustedProxyConfig {
  isCloudRun: boolean;
  trustProxyHops: number | false;
}

/**
 * Resolves Express trust-proxy setting safely.
 * On Cloud Run (behind Google Frontend), exactly 1 reverse proxy hop is trusted
 * so Express derives `req.ip` from the rightmost proxy-appended address and ignores
 * attacker-spoofed leftmost X-Forwarded-For entries.
 * On direct local connections, trust proxy is disabled completely.
 */
export function resolveTrustedProxy(env: NodeJS.ProcessEnv = process.env): TrustedProxyConfig {
  const isCloudRun = Boolean(env.K_SERVICE && env.K_SERVICE.trim());
  const explicitTrustProxy = env.TRUST_PROXY === '1' || env.TRUST_PROXY === 'true';
  return {
    isCloudRun,
    trustProxyHops: isCloudRun || explicitTrustProxy ? 1 : false,
  };
}

/**
 * Extracts a rate-limiting client IP that cannot be trivially spoofed by
 * arbitrary X-Forwarded-For headers.
 * - Without a trusted proxy: ignores X-Forwarded-For completely and uses socket remoteAddress.
 * - Behind 1 trusted proxy (Cloud Run GFE): extracts the rightmost hop appended by the proxy
 *   (or Express's computed req.ip when Express trust proxy=1 is configured).
 */
export function getClientIp(req: Request, trustProxyHops: number | false): string {
  if (!trustProxyHops) {
    return normalizeIp(req.socket?.remoteAddress || 'unknown');
  }

  // Express populates req.ip using proxy-addr respecting `app.set('trust proxy', 1)`.
  // As an extra guard (for unit tests or custom wrappers), inspect X-Forwarded-For from the RIGHT.
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const parts = xff
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      // With 1 trusted proxy hop, the proxy appends the true peer IP as the last entry.
      // An attacker sending "X-Forwarded-For: 1.2.3.4" produces "1.2.3.4, <real-client-ip>".
      const idx = Math.max(0, parts.length - trustProxyHops);
      return normalizeIp(parts[idx]);
    }
  }

  return normalizeIp(req.ip || req.socket?.remoteAddress || 'unknown');
}

function normalizeIp(ip: string): string {
  const trimmed = ip.trim();
  if (trimmed.startsWith('::ffff:')) {
    return trimmed.slice(7);
  }
  return trimmed || 'unknown';
}

export function isSecureRequest(req: Request, trustProxyHops: number | false): boolean {
  if (req.secure) return true;
  if (trustProxyHops) {
    const proto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (proto === 'https') return true;
  }
  return false;
}

/**
 * Builds Set-Cookie header for the HttpOnly admin session cookie.
 * Uses `SameSite=None; Secure; Partitioned` over HTTPS (required for Cloud Run & AI Studio iframe preview)
 * and `SameSite=Lax` over localhost HTTP development.
 */
export function buildSessionCookieHeader(
  token: string,
  maxAgeMs: number,
  secure: boolean
): string {
  const maxAgeSec = Math.max(0, Math.floor(maxAgeMs / 1000));
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function setSessionCookie(
  res: Response,
  token: string,
  maxAgeMs: number,
  secure: boolean
): void {
  res.append('Set-Cookie', buildSessionCookieHeader(token, maxAgeMs, secure));
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.append('Set-Cookie', buildClearSessionCookieHeader(secure));
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;

  for (const segment of cookieHeader.split(';')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = segment.slice(0, eqIndex).trim();
    const rawVal = segment.slice(eqIndex + 1).trim();
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function extractSessionCookie(req: Request): string | null {
  const cookies = parseCookieHeader(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  return token && token.trim() ? token.trim() : null;
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against itself to keep constant-time shape without leaking length via early exit
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * CSRF protection for cookie-authenticated and auth state-changing routes.
 * Enforces:
 * 1. Exact host match between Origin (or Referer fallback) and X-Forwarded-Host / Host.
 * 2. Presence of custom non-simple header `X-Requested-With: XMLHttpRequest`.
 * 3. When an active session CSRF token is expected, exact constant-time `X-CSRF-Token` verification.
 */
export function verifyCsrfProtection(
  req: Request,
  options: {
    trustProxyHops: number | false;
    expectedCsrfToken?: string;
    requireCsrfToken?: boolean;
  }
): { ok: boolean; error?: string } {
  const xRequestedWith = String(req.headers['x-requested-with'] || '').trim();
  if (xRequestedWith !== 'XMLHttpRequest') {
    return {
      ok: false,
      error: "CSRF tekshiruvi muvaffaqiyatsiz: majburiy 'X-Requested-With' sarlavhasi yetishmayapti.",
    };
  }

  const forwardedHost = options.trustProxyHops
    ? String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase()
    : '';
  const directHost = String(req.headers.host || '').trim().toLowerCase();
  const allowedHosts = new Set([forwardedHost, directHost].filter(Boolean));

  const originHeader = String(req.headers.origin || '').trim();
  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        return {
          ok: false,
          error: "CSRF tekshiruvi muvaffaqiyatsiz: so'rov manbasi (Origin) mos kelmadi.",
        };
      }
    } catch {
      return {
        ok: false,
        error: "CSRF tekshiruvi muvaffaqiyatsiz: yaroqsiz Origin sarlavhasi.",
      };
    }
  } else {
    const refererHeader = String(req.headers.referer || '').trim();
    if (refererHeader) {
      try {
        const refererHost = new URL(refererHeader).host.toLowerCase();
        if (allowedHosts.size > 0 && !allowedHosts.has(refererHost)) {
          return {
            ok: false,
            error: "CSRF tekshiruvi muvaffaqiyatsiz: Referer domeni mos kelmadi.",
          };
        }
      } catch {
        return {
          ok: false,
          error: "CSRF tekshiruvi muvaffaqiyatsiz: yaroqsiz Referer sarlavhasi.",
        };
      }
    }
  }

  if (options.requireCsrfToken) {
    const providedCsrf = String(req.headers['x-csrf-token'] || '').trim();
    if (
      !options.expectedCsrfToken ||
      !providedCsrf ||
      !timingSafeStringEqual(providedCsrf, options.expectedCsrfToken)
    ) {
      return {
        ok: false,
        error: 'CSRF tekshiruvi muvaffaqiyatsiz: yaroqsiz yoki eskirgan CSRF tokeni.',
      };
    }
  }

  return { ok: true };
}

/**
 * Sliding-window brute-force rate limiter keyed by trusted client IP + bucket.
 */
export class RateLimiter {
  private readonly entries = new Map<string, { attempts: number; resetAt: number }>();
  private readonly maxAttempts: number;
  private readonly windowMs: number;

  constructor(maxAttempts = 8, windowMs = 5 * 60 * 1000) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
  }

  check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec?: number } {
    this.pruneExpired(now);
    const entry = this.entries.get(key);
    if (!entry || now >= entry.resetAt) {
      return { allowed: true };
    }
    if (entry.attempts >= this.maxAttempts) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
      };
    }
    return { allowed: true };
  }

  recordFailure(key: string, now = Date.now()): void {
    const entry = this.entries.get(key);
    if (!entry || now >= entry.resetAt) {
      this.entries.set(key, { attempts: 1, resetAt: now + this.windowMs });
    } else {
      entry.attempts += 1;
    }
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  private pruneExpired(now: number): void {
    if (this.entries.size < 500) return;
    for (const [k, v] of this.entries.entries()) {
      if (now >= v.resetAt) {
        this.entries.delete(k);
      }
    }
  }
}

/**
 * One-time cryptographic bootstrap challenge manager.
 * Used ONLY during first-run owner bootstrap when `ADMIN_OWNER_EMAIL` is not pre-configured.
 * - Never hardcoded, never stored in client code or localStorage, never returned in HTTP responses.
 * - Emitted once to server logs (Cloud Run Logs Viewer — IAM-restricted to GCP project owner).
 * - Single-use, short-lived (15 minutes), locked after 5 failed attempts.
 */
export class BootstrapChallengeManager {
  private codeHash: string | null = null;
  private expiresAt = 0;
  private consumed = false;
  private failedAttempts = 0;
  private readonly ttlMs: number;
  private readonly maxFailedAttempts = 5;

  constructor(ttlMs = 15 * 60 * 1000) {
    this.ttlMs = ttlMs;
  }

  /**
   * Ensures an active challenge exists and returns the plaintext ONCE upon creation
   * so the server boot log can display it to the Cloud Run project owner.
   */
  issueChallenge(now = Date.now()): { issued: boolean; plaintextCode?: string; expiresAt: number } {
    if (this.consumed) {
      return { issued: false, expiresAt: 0 };
    }
    if (this.codeHash && now < this.expiresAt && this.failedAttempts < this.maxFailedAttempts) {
      return { issued: false, expiresAt: this.expiresAt };
    }

    const raw = crypto.randomBytes(18).toString('base64url').toUpperCase();
    const formatted = `${raw.slice(0, 6)}-${raw.slice(6, 12)}-${raw.slice(12, 18)}-${raw.slice(18, 24)}`;
    this.codeHash = sha256Hex(formatted);
    this.expiresAt = now + this.ttlMs;
    this.failedAttempts = 0;

    return {
      issued: true,
      plaintextCode: formatted,
      expiresAt: this.expiresAt,
    };
  }

  isAvailable(now = Date.now()): boolean {
    return (
      !this.consumed &&
      Boolean(this.codeHash) &&
      now < this.expiresAt &&
      this.failedAttempts < this.maxFailedAttempts
    );
  }

  verifyAndConsume(providedCode: string, now = Date.now()): { ok: boolean; reason?: string } {
    if (this.consumed) {
      return { ok: false, reason: 'already_consumed' };
    }
    if (!this.codeHash || now >= this.expiresAt) {
      return { ok: false, reason: 'expired' };
    }
    if (this.failedAttempts >= this.maxFailedAttempts) {
      return { ok: false, reason: 'locked' };
    }

    const normalized = providedCode.trim().toUpperCase();
    if (!normalized) {
      this.failedAttempts += 1;
      return { ok: false, reason: 'invalid' };
    }

    const providedHash = sha256Hex(normalized);
    if (!timingSafeStringEqual(providedHash, this.codeHash)) {
      this.failedAttempts += 1;
      return { ok: false, reason: 'invalid' };
    }

    this.consumed = true;
    this.codeHash = null;
    return { ok: true };
  }

  markConsumed(): void {
    this.consumed = true;
    this.codeHash = null;
  }
}

export function setNoStoreSecurityHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}
