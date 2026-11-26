/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Automated Security, Zero-Secrets ADC & Product Integrity Test Suite
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';

import {
  BootstrapChallengeManager,
  RateLimiter,
  SESSION_COOKIE_NAME,
  buildSessionCookieHeader,
  getClientIp,
  resolveTrustedProxy,
  verifyCsrfProtection,
} from '../src/server/security';
import {
  AdminSessionManager,
  FailClosedCloudMemoryStore,
  LocalDevFileAdminStore,
} from '../src/server/sessionStore';
import {
  FirebaseAdminRuntime,
  discoverProjectId,
  validatePublicFirebaseConfig,
} from '../src/server/firebaseAdmin';
import { createAdminApiRouter } from '../src/server/adminAuthRoutes';
import {
  CITY_PRESETS,
  calculateAstronomicalPrayerTimes,
  resolvePrayerTimes,
} from '../src/utils/prayerTimes';
import type { PrayerTimeOverride } from '../src/types/quran';

async function startTestServer(router: express.Router, trustProxy: number | false = 1) {
  const app = express();
  app.set('trust proxy', trustProxy);
  app.use(express.json());
  app.use('/api', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function extractSetCookieValue(res: Response, cookieName: string): { rawHeader: string; value: string } {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(new RegExp(`${cookieName}=([^;]+)`));
  return {
    rawHeader: setCookie,
    value: match ? decodeURIComponent(match[1]) : '',
  };
}

// =========================================================================
// 1. ZERO-MANUAL-SECRETS FIREBASE ADC & MANAGEMENT API WEB APP DISCOVERY
// =========================================================================

test('Firebase Management API Web App discovery succeeds with ADC token and caches result', async () => {
  let fetchCalls = 0;
  const mockFetch = (async (url: string | URL) => {
    fetchCalls += 1;
    const u = decodeURIComponent(String(url));
    if (u.endsWith('/webApps')) {
      return new Response(
        JSON.stringify({
          apps: [{ appId: '1:481023568002:web:abc123456789' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/webApps/1:481023568002:web:abc123456789/config')) {
      return new Response(
        JSON.stringify({
          apiKey: 'AIzaSyTESTKEY1234567890ABCDEFGHIJKLMN',
          authDomain: 'odiljon-qori-prod.firebaseapp.com',
          projectId: 'odiljon-qori-prod',
          storageBucket: 'odiljon-qori-prod.firebasestorage.app',
          messagingSenderId: '481023568002',
          appId: '1:481023568002:web:abc123456789',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  const runtime = new FirebaseAdminRuntime({
    env: { GOOGLE_CLOUD_PROJECT: 'odiljon-qori-prod', K_SERVICE: 'odiljon-prod' },
    rootDir: os.tmpdir(),
    fetchImpl: mockFetch,
    getAdcAccessToken: async () => 'mock-adc-access-token',
  });

  const first = await runtime.resolvePublicClientConfig(false);
  assert.equal(first.isComplete, true);
  assert.equal(first.source, 'adc-discovery');
  assert.equal(first.config.projectId, 'odiljon-qori-prod');
  assert.equal(fetchCalls, 2);

  // Second call uses cache (zero extra HTTP calls)
  const second = await runtime.resolvePublicClientConfig(false);
  assert.equal(second.source, 'adc-discovery');
  assert.equal(fetchCalls, 2);
});

test('Firebase Management API 403 surfaces honest roles/firebase.viewer remediation without fabricating config', async () => {
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        error: { code: 403, message: 'Firebase Management API has not been used in project or it is disabled.' },
      }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  const runtime = new FirebaseAdminRuntime({
    env: { GOOGLE_CLOUD_PROJECT: 'odiljon-qori-prod', K_SERVICE: 'odiljon-prod' },
    rootDir: os.tmpdir(),
    fetchImpl: mockFetch,
    getAdcAccessToken: async () => 'mock-adc-token',
  });

  const res = await runtime.resolvePublicClientConfig(true);
  assert.equal(res.isComplete, false);
  assert.equal(res.source, 'none');
  assert.equal(res.discoveryStatus.succeeded, false);
  assert.equal(res.discoveryStatus.requiredRole, 'roles/firebase.viewer');
  assert.equal(res.config.apiKey, '');
});

test('Placeholder Firebase values are strictly rejected by validator and project discovery', () => {
  const discovered = discoverProjectId(
    { VITE_FIREBASE_PROJECT_ID: 'your-project-id', GOOGLE_CLOUD_PROJECT: 'real-quran-proj' },
    os.tmpdir()
  );
  assert.equal(discovered.projectId, 'real-quran-proj');
  assert.equal(discovered.source, 'GOOGLE_CLOUD_PROJECT');

  const validated = validatePublicFirebaseConfig({
    apiKey: 'AIzaSyXXXXXX_placeholder',
    authDomain: 'your-project-id.firebaseapp.com',
    projectId: 'your-project-id',
    storageBucket: 'your-project-id.appspot.com',
    messagingSenderId: '123456789012',
    appId: '1:123456789012:web:abcdef123456',
  });
  assert.equal(validated.isComplete, false);
  assert.equal(validated.missingKeys.length, 6);
});

// =========================================================================
// 2. SINGLE PERMANENT OWNER BOOTSTRAP, PUBLIC REGISTRATION 403 & SESSION FLOW
// =========================================================================

test('One-time owner bootstrap locks permanently, blocks replay & public registration, and issues HttpOnly cookie', async () => {
  const tmpStoreFile = path.join(os.tmpdir(), `odiljon-test-store-${Date.now()}.json`);
  const store = new LocalDevFileAdminStore(tmpStoreFile);
  const sessionManager = new AdminSessionManager(store);
  const bootstrapChallenge = new BootstrapChallengeManager(15 * 60 * 1000);
  const issued = bootstrapChallenge.issueChallenge();
  assert.equal(issued.issued, true);
  assert.ok(issued.plaintextCode);

  const runtime = new FirebaseAdminRuntime({
    env: { GOOGLE_CLOUD_PROJECT: 'odiljon-test-proj' },
    rootDir: os.tmpdir(),
    getAdcAccessToken: async () => null,
  });

  const router = createAdminApiRouter({
    firebaseRuntime: runtime,
    sessionManager,
    bootstrapChallenge,
    env: { GOOGLE_CLOUD_PROJECT: 'odiljon-test-proj' },
    trustedProxy: { isCloudRun: true, trustProxyHops: 1 },
    verifyIdTokenOverride: async (token) => {
      if (token === 'valid-owner-token') {
        return {
          ok: true,
          identity: {
            uid: 'uid-owner-1',
            email: 'owner@example.com',
            emailVerified: true,
            displayName: 'Odiljon Owner',
            signInProvider: 'google.com',
          },
        };
      }
      if (token === 'unverified-email-token') {
        return {
          ok: true,
          identity: {
            uid: 'uid-unverified',
            email: 'unverified@example.com',
            emailVerified: false,
            displayName: 'Unverified',
            signInProvider: 'google.com',
          },
        };
      }
      return { ok: false, error: 'Invalid ID token' };
    },
  });

  const srv = await startTestServer(router, 1);
  try {
    // Public registration endpoints MUST always return 403
    for (const blockedPath of ['/api/admin/register', '/api/admin/create', '/api/admin/users']) {
      const r = await fetch(`${srv.baseUrl}${blockedPath}`, { method: 'POST' });
      assert.equal(r.status, 403, `Expected 403 on ${blockedPath}`);
    }

    // Status exposes bootstrapRequired=true but NEVER leaks bootstrap code
    const statusRes = await fetch(`${srv.baseUrl}/api/admin/status`);
    const statusJson = (await statusRes.json()) as any;
    assert.equal(statusJson.ownerConfigured, false);
    assert.equal(statusJson.bootstrapRequired, true);
    assert.equal(JSON.stringify(statusJson).includes(issued.plaintextCode!), false);

    // Unverified Google email is rejected
    const unverifiedRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Forwarded-Proto': 'https',
        Origin: srv.baseUrl,
      },
      body: JSON.stringify({
        idToken: 'unverified-email-token',
        bootstrapCode: issued.plaintextCode,
      }),
    });
    assert.equal(unverifiedRes.status, 403);

    // Valid owner + one-time code succeeds over HTTPS proxy and sets HttpOnly; Secure; SameSite=None; Partitioned
    const bootRes = await fetch(`${srv.baseUrl}/api/admin/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Forwarded-Proto': 'https',
        Origin: srv.baseUrl,
      },
      body: JSON.stringify({
        idToken: 'valid-owner-token',
        bootstrapCode: issued.plaintextCode,
      }),
    });
    assert.equal(bootRes.status, 201);
    const bootJson = (await bootRes.json()) as any;
    assert.equal(bootJson.authenticated, true);
    assert.equal(bootJson.admin.email, 'owner@example.com');
    assert.equal('sessionToken' in bootJson, false, 'Raw sessionToken must NEVER appear in JSON body');
    assert.ok(bootJson.csrfToken, 'CSRF token must be returned for authenticated double-submit');

    const { rawHeader, value: cookieVal } = extractSetCookieValue(bootRes, SESSION_COOKIE_NAME);
    assert.ok(rawHeader.includes('HttpOnly'));
    assert.ok(rawHeader.includes('Secure'));
    assert.ok(rawHeader.includes('SameSite=None'));
    assert.ok(rawHeader.includes('Partitioned'));
    assert.ok(cookieVal.includes('.'));

    // Second bootstrap attempt MUST fail with 403 (single permanent owner locked)
    const secondBoot = await fetch(`${srv.baseUrl}/api/admin/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: srv.baseUrl,
      },
      body: JSON.stringify({
        idToken: 'valid-owner-token',
        bootstrapCode: issued.plaintextCode,
      }),
    });
    assert.equal(secondBoot.status, 403);

    // Logout without valid CSRF token is rejected (403)
    const badCsrfLogout = await fetch(`${srv.baseUrl}/api/admin/logout`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieVal)}`,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': 'wrong-csrf-token',
        Origin: srv.baseUrl,
      },
    });
    assert.equal(badCsrfLogout.status, 403);

    // Logout with valid CSRF token succeeds and invalidates session
    const logoutRes = await fetch(`${srv.baseUrl}/api/admin/logout`, {
      method: 'POST',
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieVal)}`,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': bootJson.csrfToken,
        Origin: srv.baseUrl,
      },
    });
    assert.equal(logoutRes.status, 200);

    // Reusing logged-out cookie fails with 401
    const afterLogout = await fetch(`${srv.baseUrl}/api/admin/session`, {
      headers: {
        Cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieVal)}`,
      },
    });
    assert.equal(afterLogout.status, 401);

    // Simulated restart: fresh AdminSessionManager pointed at same persistent file still rejects revoked cookie
    const restartedManager = new AdminSessionManager(new LocalDevFileAdminStore(tmpStoreFile));
    const verifyAfterRestart = await restartedManager.verifyCookieToken(cookieVal);
    assert.equal(verifyAfterRestart.valid, false);
    assert.equal(verifyAfterRestart.reason, 'revoked');
  } finally {
    await srv.close();
    fs.rmSync(tmpStoreFile, { force: true });
  }
});

// =========================================================================
// 3. GLOBAL REVOKE-ALL & CLOUD FAIL-CLOSED RESTART INVARIANT
// =========================================================================

test('Global revoke-all bumps tokenVersion and invalidates all active sessions; fail-closed memory never resurrects tokens', async () => {
  const store = new FailClosedCloudMemoryStore();
  const owner = {
    uid: 'owner-uid',
    email: 'owner@example.com',
    displayName: 'Owner',
    role: 'admin' as const,
    isPermanentOwner: true as const,
    isActive: true,
    tokenVersion: 1,
    bootstrappedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await store.claimOwnerOnce(owner);

  const mgr = new AdminSessionManager(store);
  const s1 = await mgr.createSession(owner);
  const s2 = await mgr.createSession(owner);

  assert.equal((await mgr.verifyCookieToken(s1.cookieToken)).valid, true);
  assert.equal((await mgr.verifyCookieToken(s2.cookieToken)).valid, true);

  const revoked = await mgr.revokeAllForOwner(owner.uid);
  assert.equal(revoked.newTokenVersion, 2);
  assert.equal(revoked.revokedCount, 2);

  assert.equal((await mgr.verifyCookieToken(s1.cookieToken)).valid, false);
  assert.equal((await mgr.verifyCookieToken(s2.cookieToken)).valid, false);

  // Simulated Cloud Run cold start with fresh fail-closed store rejects unknown prior cookie
  const freshColdStartMgr = new AdminSessionManager(new FailClosedCloudMemoryStore());
  const coldCheck = await freshColdStartMgr.verifyCookieToken(s1.cookieToken);
  assert.equal(coldCheck.valid, false);
  assert.equal(coldCheck.reason, 'not_found');
});

// =========================================================================
// 4. CSRF & SPOOF-RESISTANT TRUSTED-PROXY RATE LIMITING
// =========================================================================

test('Spoofing leftmost X-Forwarded-For does NOT bypass Cloud Run rate limiter', () => {
  const proxyCfg = resolveTrustedProxy({ K_SERVICE: 'odiljon-prod' });
  assert.equal(proxyCfg.isCloudRun, true);
  assert.equal(proxyCfg.trustProxyHops, 1);

  const limiter = new RateLimiter(3, 60_000);
  const realClientIp = '203.0.113.77';

  // Attacker varies leftmost spoofed IP on every request; proxy appends realClientIp on the right
  const spoofedIps = ['10.0.0.1', '198.51.100.2', '192.0.2.3', '8.8.8.8'];
  for (let i = 0; i < 3; i++) {
    const fakeReq = {
      headers: { 'x-forwarded-for': `${spoofedIps[i]}, ${realClientIp}` },
      socket: { remoteAddress: '127.0.0.1' },
    } as any;
    const ip = getClientIp(fakeReq, proxyCfg.trustProxyHops);
    assert.equal(ip, realClientIp);
    assert.equal(limiter.check(ip).allowed, true);
    limiter.recordFailure(ip);
  }

  // 4th attempt with yet another spoofed leftmost IP is STILL blocked
  const fourthReq = {
    headers: { 'x-forwarded-for': `${spoofedIps[3]}, ${realClientIp}` },
    socket: { remoteAddress: '127.0.0.1' },
  } as any;
  const blockedIp = getClientIp(fourthReq, proxyCfg.trustProxyHops);
  assert.equal(blockedIp, realClientIp);
  assert.equal(limiter.check(blockedIp).allowed, false);
});

test('CSRF verifier blocks cross-origin Origin and missing X-Requested-With header', () => {
  const missingHeader = verifyCsrfProtection(
    { headers: { host: 'odiljon.run.app', origin: 'https://odiljon.run.app' } } as any,
    { trustProxyHops: 1 }
  );
  assert.equal(missingHeader.ok, false);

  const crossOrigin = verifyCsrfProtection(
    {
      headers: {
        host: 'odiljon.run.app',
        origin: 'https://evil.example.com',
        'x-requested-with': 'XMLHttpRequest',
      },
    } as any,
    { trustProxyHops: 1 }
  );
  assert.equal(crossOrigin.ok, false);

  const cookieHeader = buildSessionCookieHeader('abc.xyz', 60000, true);
  assert.ok(cookieHeader.includes('HttpOnly'));
  assert.ok(cookieHeader.includes('Secure'));
  assert.ok(cookieHeader.includes('SameSite=None'));
  assert.ok(cookieHeader.includes('Partitioned'));
});

// =========================================================================
// 5. FIRESTORE & STORAGE SECURITY RULES STATIC COMPLIANCE
// =========================================================================

test('firestore.rules and storage.rules enforce single admin owner, published-only surahs, and private user scopes', () => {
  const fsRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const stRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');

  assert.ok(fsRules.includes("resource.data.isPublished == true"), 'Public surah reads must require isPublished == true');
  assert.ok(fsRules.includes('match /prayer_times_overrides/{cityId}'), 'Prayer overrides collection must be ruled');
  assert.ok(fsRules.includes('match /users/{userId}'), 'Private user subcollections must be owner-scoped');
  assert.ok(fsRules.includes('allow read, write: if false;'), 'Default deny-all catch-all must exist');
  assert.ok(!fsRules.includes('allow write: if true'), 'Wildcard public write must never exist');

  assert.ok(stRules.includes("request.auth.token.get('role', '') == 'admin'"), 'Storage writes must verify admin custom claim');
  assert.ok(stRules.includes("request.auth.token.get('isPermanentAdmin', false) == true"), 'Storage writes must verify permanent owner claim');
  assert.ok(stRules.includes('allow delete: if isAdmin();'), 'Storage delete must be separated from create/update resource checks');
});

// =========================================================================
// 6. ASTRONOMICAL PRAYER TIMES & ADMIN OVERRIDE PROTECTION
// =========================================================================

test("Astronomical prayer times engine computes valid Hanafi vs Shafi'i times and strictly protects Admin overrides", () => {
  const toshkent = CITY_PRESETS.find((c) => c.id === 'toshkent')!;
  assert.ok(toshkent, 'Toshkent preset must exist');
  const date = new Date(2026, 4, 15, 12, 0, 0); // May 15, 2026

  const hanafi = calculateAstronomicalPrayerTimes({
    date,
    lat: toshkent.lat,
    lng: toshkent.lng,
    utcOffsetHours: toshkent.utcOffsetHours,
    method: 'uzbekistan',
    madhhab: 'hanafi',
  });
  const shafii = calculateAstronomicalPrayerTimes({
    date,
    lat: toshkent.lat,
    lng: toshkent.lng,
    utcOffsetHours: toshkent.utcOffsetHours,
    method: 'uzbekistan',
    madhhab: 'shafii',
  });

  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  assert.ok(toMin(hanafi.fajr) < toMin(hanafi.sunrise));
  assert.ok(toMin(hanafi.sunrise) < toMin(hanafi.dhuhr));
  assert.ok(toMin(hanafi.dhuhr) < toMin(hanafi.asr));
  assert.ok(toMin(hanafi.asr) < toMin(hanafi.maghrib));
  assert.ok(toMin(hanafi.maghrib) < toMin(hanafi.isha));
  // Hanafi Asr shadow factor (2x) is strictly later than Shafi'i (1x)
  assert.ok(toMin(hanafi.asr) > toMin(shafii.asr), "Hanafi Asr must be later than Shafi'i Asr");

  // Admin override protection: astronomical engine MUST NEVER overwrite admin-entered times
  const adminOverride: PrayerTimeOverride = {
    cityId: 'toshkent',
    cityName: 'Toshkent',
    times: {
      fajr: '03:35',
      sunrise: '05:06',
      dhuhr: '12:25',
      asr: '17:20',
      maghrib: '19:38',
      isha: '21:10',
    },
    note: "O'zbekiston Musulmonlari Idorasi rasmiy taqvimi",
    sourceLabel: 'Admin tasdiqlagan jadval',
    protectedByAdmin: true,
    updatedAt: new Date().toISOString(),
    updatedBy: 'owner@example.com',
  };

  const resolved = resolvePrayerTimes({
    date,
    lat: toshkent.lat,
    lng: toshkent.lng,
    utcOffsetHours: toshkent.utcOffsetHours,
    method: 'uzbekistan',
    madhhab: 'hanafi',
    cityId: 'toshkent',
    adminOverrides: { toshkent: adminOverride },
  });

  assert.equal(resolved.isAdminOverride, true);
  assert.deepEqual(resolved.times, adminOverride.times);
  assert.equal(resolved.sourceLabel, adminOverride.sourceLabel);
});
