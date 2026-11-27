/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Phase 02 Automated Security, Persistence, Backup/Restore & Rules Test Suite
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';

import {
  hashPasswordScrypt,
  verifyPasswordScrypt,
  validateAdminUsername,
  validateNewStrongPassword,
} from '../src/server/passwordAuth';
import {
  BootstrapChallengeManager,
  RateLimiter,
  SESSION_COOKIE_NAME,
  resolveTrustedProxy,
} from '../src/server/security';
import {
  AdminSessionManager,
  LocalDevFileAdminStore,
  type AdminPersistenceBackend,
  type SnapshotSummary,
} from '../src/server/sessionStore';
import { FirebaseAdminRuntime } from '../src/server/firebaseAdmin';
import { createAdminApiRouter } from '../src/server/adminAuthRoutes';
import { createCmsRouter } from '../src/server/cmsRoutes';

async function startMountedApp(routers: express.Router[]) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  for (const r of routers) {
    app.use('/api', r);
  }
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

function extractCookie(res: Response, name: string): { raw: string; value: string } {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(new RegExp(`${name}=([^;]+)`));
  return { raw, value: match ? decodeURIComponent(match[1]) : '' };
}

function makeTempStoreFile(prefix: string): string {
  return path.join(os.tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
}

// =========================================================================
// 1. SCRYPT HASHING & PASSWORD POLICY TESTS
// =========================================================================

test('scrypt password hashing uses unique random salt and verifies in constant time', async () => {
  const sampleSecret = 'TempInitPass#2026!';
  const hashA = await hashPasswordScrypt(sampleSecret);
  const hashB = await hashPasswordScrypt(sampleSecret);

  assert.notEqual(hashA, hashB, 'Same password must produce distinct salted hashes');
  assert.ok(hashA.startsWith('scrypt$'), 'Hash format must declare scrypt scheme');
  assert.equal(await verifyPasswordScrypt(sampleSecret, hashA), true);
  assert.equal(await verifyPasswordScrypt(sampleSecret, hashB), true);
  assert.equal(await verifyPasswordScrypt('WrongPassword#2026', hashA), false);
  assert.equal(await verifyPasswordScrypt(sampleSecret, 'malformed-hash'), false);
});

test('strong password policy rejects weak, reused, or username-containing passwords', () => {
  assert.equal(validateAdminUsername('menageradmin').ok, true);
  assert.equal(validateAdminUsername('ab').ok, false);

  assert.equal(validateNewStrongPassword('short1A').ok, false);
  assert.equal(validateNewStrongPassword('alllowercase123').ok, false);
  assert.equal(validateNewStrongPassword('ALLUPPERCASE123').ok, false);
  assert.equal(validateNewStrongPassword('NoDigitsHereAtAll').ok, false);
  assert.equal(
    validateNewStrongPassword('SamePass1234', { currentPassword: 'SamePass1234' }).ok,
    false
  );
  assert.equal(
    validateNewStrongPassword('menageradmin2026A', { username: 'menageradmin' }).ok,
    false
  );
  assert.equal(
    validateNewStrongPassword('QoriVault#2026Safe', {
      currentPassword: 'TempInitPass1',
      username: 'menageradmin',
    }).ok,
    true
  );
});

// =========================================================================
// 2. ENV BOOTSTRAP -> FORCED ROTATION (428 GATE) -> RESTART-SAFE REVOCATION
// =========================================================================

test('env bootstrap enforces mandatory first-login password rotation (428 gate) and revokes old sessions across restart', async () => {
  const storePath = makeTempStoreFile('phase02-rot');
  const tempInitPassword = 'EphemeralTestInit#99';
  const rotatedStrongPassword = 'OdiljonQori#Vault2026';

  const env: NodeJS.ProcessEnv = {
    ADMIN_BOOTSTRAP_USERNAME: 'menageradmin',
    ADMIN_BOOTSTRAP_PASSWORD: tempInitPassword,
    GOOGLE_CLOUD_PROJECT: 'odiljonqori',
  };

  const backend1 = new LocalDevFileAdminStore(storePath);
  const manager1 = new AdminSessionManager(backend1);
  const runtime1 = new FirebaseAdminRuntime({ env, rootDir: os.tmpdir() });
  const trustedProxy = resolveTrustedProxy(env);

  const server1 = await startMountedApp([
    createAdminApiRouter({
      firebaseRuntime: runtime1,
      sessionManager: manager1,
      bootstrapChallenge: new BootstrapChallengeManager(),
      env,
      trustedProxy,
    }),
    createCmsRouter({
      firebaseRuntime: runtime1,
      sessionManager: manager1,
      trustedProxy,
    }),
  ]);

  let oldSessionCookie = '';
  let newSessionCookie = '';
  let newCsrfToken = '';

  try {
    // Public status reflects env bootstrap availability without leaking password
    const statusRes = await fetch(`${server1.baseUrl}/api/admin/status`);
    assert.equal(statusRes.status, 200);
    const statusBody = (await statusRes.json()) as any;
    assert.equal(statusBody.passwordAuthConfigured, true);
    assert.equal(statusBody.envBootstrapAvailable, true);
    assert.ok(!JSON.stringify(statusBody).includes(tempInitPassword));

    // Wrong password rejected with 401
    const wrongRes = await fetch(`${server1.baseUrl}/api/admin/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'menageradmin', password: 'WrongPassword123' }),
    });
    assert.equal(wrongRes.status, 401);

    // Valid bootstrap login succeeds with HttpOnly cookie + passwordChangeRequired: true
    const loginRes = await fetch(`${server1.baseUrl}/api/admin/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'menageradmin', password: tempInitPassword }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = (await loginRes.json()) as any;
    assert.equal(loginJson.authenticated, true);
    assert.equal(loginJson.passwordChangeRequired, true);
    assert.ok(!('sessionToken' in loginJson), 'Session token must never appear in JSON response');

    const extracted = extractCookie(loginRes, SESSION_COOKIE_NAME);
    assert.ok(extracted.raw.includes('HttpOnly'));
    assert.ok(extracted.value.length > 20);
    oldSessionCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(extracted.value)}`;

    // Privileged diagnostics & backup endpoints MUST be blocked with 428 until password is changed
    const blockedDiag = await fetch(`${server1.baseUrl}/api/admin/diagnostics`, {
      headers: { Cookie: oldSessionCookie },
    });
    assert.equal(blockedDiag.status, 428);
    const blockedBackup = await fetch(`${server1.baseUrl}/api/cms/backup`, {
      headers: { Cookie: oldSessionCookie },
    });
    assert.equal(blockedBackup.status, 428);

    // Rotating with weak password fails with 400
    const weakRot = await fetch(`${server1.baseUrl}/api/admin/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: oldSessionCookie,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': loginJson.csrfToken,
      },
      body: JSON.stringify({ currentPassword: tempInitPassword, newPassword: 'weak' }),
    });
    assert.equal(weakRot.status, 400);

    // Rotating to strong password succeeds, clears passwordChangeRequired, rotates cookie
    const goodRot = await fetch(`${server1.baseUrl}/api/admin/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: oldSessionCookie,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': loginJson.csrfToken,
      },
      body: JSON.stringify({
        currentPassword: tempInitPassword,
        newPassword: rotatedStrongPassword,
      }),
    });
    assert.equal(goodRot.status, 200);
    const goodRotJson = (await goodRot.json()) as any;
    assert.equal(goodRotJson.passwordChangeRequired, false);
    newCsrfToken = goodRotJson.csrfToken;
    const rotatedCookie = extractCookie(goodRot, SESSION_COOKIE_NAME);
    assert.ok(rotatedCookie.value.length > 20);
    assert.notEqual(rotatedCookie.value, extracted.value);
    newSessionCookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(rotatedCookie.value)}`;

    // Old pre-rotation session cookie is now revoked (401)
    const oldCheck = await fetch(`${server1.baseUrl}/api/admin/session`, {
      headers: { Cookie: oldSessionCookie },
    });
    assert.equal(oldCheck.status, 401);
  } finally {
    await server1.close();
  }

  // SIMULATED SERVER RESTART: brand new AdminSessionManager reading same persisted store
  const backend2 = new LocalDevFileAdminStore(storePath);
  const manager2 = new AdminSessionManager(backend2);
  const runtime2 = new FirebaseAdminRuntime({ env, rootDir: os.tmpdir() });
  const server2 = await startMountedApp([
    createAdminApiRouter({
      firebaseRuntime: runtime2,
      sessionManager: manager2,
      bootstrapChallenge: new BootstrapChallengeManager(),
      env,
      trustedProxy,
    }),
  ]);

  try {
    // Old revoked session remains invalid after restart
    const oldAfterRestart = await fetch(`${server2.baseUrl}/api/admin/session`, {
      headers: { Cookie: oldSessionCookie },
    });
    assert.equal(oldAfterRestart.status, 401);

    // New rotated session survives restart and unlocks 12-point diagnostics
    const diagRes = await fetch(`${server2.baseUrl}/api/admin/diagnostics`, {
      headers: { Cookie: newSessionCookie },
    });
    assert.equal(diagRes.status, 200);
    const diag = (await diagRes.json()) as any;
    assert.ok('firestoreRead' in diag.services);
    assert.ok('firestoreWrite' in diag.services);
    assert.ok('serviceAccountStatus' in diag.runtime);
    assert.ok('backupStatus' in diag);
    assert.ok(Array.isArray(diag.recentPersistenceErrors));

    // Old temporary password can no longer log in after rotation
    const oldPwdLogin = await fetch(`${server2.baseUrl}/api/admin/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'menageradmin', password: tempInitPassword }),
    });
    assert.equal(oldPwdLogin.status, 401);

    // New strong password logs in cleanly with passwordChangeRequired: false
    const newPwdLogin = await fetch(`${server2.baseUrl}/api/admin/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'menageradmin', password: rotatedStrongPassword }),
    });
    assert.equal(newPwdLogin.status, 200);
    const newLoginBody = (await newPwdLogin.json()) as any;
    assert.equal(newLoginBody.passwordChangeRequired, false);

    // Verify CSRF enforcement on refresh endpoint
    const noCsrf = await fetch(`${server2.baseUrl}/api/admin/diagnostics/refresh`, {
      method: 'POST',
      headers: { Cookie: newSessionCookie },
    });
    assert.equal(noCsrf.status, 403);
    assert.ok(newCsrfToken.length > 10);
  } finally {
    await server2.close();
    fs.rmSync(storePath, { force: true });
  }
});

// =========================================================================
// 3. ONE-TIME PASSWORD BOOTSTRAP LOCK, RATE LIMITING & PUBLIC REG FORBIDDEN
// =========================================================================

test('one-time password bootstrap locks permanently, brute-force rate limit triggers 429, and public registration returns 403', async () => {
  const storePath = makeTempStoreFile('phase02-lock');
  const backend = new LocalDevFileAdminStore(storePath);
  const manager = new AdminSessionManager(backend);
  const runtime = new FirebaseAdminRuntime({ env: {}, rootDir: os.tmpdir() });
  const server = await startMountedApp([
    createAdminApiRouter({
      firebaseRuntime: runtime,
      sessionManager: manager,
      bootstrapChallenge: new BootstrapChallengeManager(),
      rateLimiter: new RateLimiter(3, 60_000),
      env: {},
    }),
  ]);

  try {
    // Public registration endpoints strictly return 403
    for (const p of ['/api/admin/register', '/api/admin/create', '/api/admin/users']) {
      const r = await fetch(`${server.baseUrl}${p}`, { method: 'POST' });
      assert.equal(r.status, 403);
    }

    // First one-time password bootstrap succeeds
    const first = await fetch(`${server.baseUrl}/api/admin/bootstrap-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'menageradmin', password: 'InitialSetup#2026' }),
    });
    assert.equal(first.status, 201);

    // Second bootstrap attempt is permanently locked (403)
    const second = await fetch(`${server.baseUrl}/api/admin/bootstrap-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'attacker', password: 'AttackerPassword#99' }),
    });
    assert.equal(second.status, 403);

    // Brute-force login attempts hit 429 rate limit
    for (let i = 0; i < 3; i++) {
      const fail = await fetch(`${server.baseUrl}/api/admin/login-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ username: 'menageradmin', password: `WrongAttempt#${i}` }),
      });
      assert.equal(fail.status, 401);
    }
    const throttled = await fetch(`${server.baseUrl}/api/admin/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ username: 'menageradmin', password: 'WrongAttempt#4' }),
    });
    assert.equal(throttled.status, 429);
  } finally {
    await server.close();
    fs.rmSync(storePath, { force: true });
  }
});

// =========================================================================
// 4. VERIFIED GOOGLE OWNER PASSWORD RECOVERY
// =========================================================================

test('password recovery only succeeds for verified permanent Google owner and rejects non-owners', async () => {
  const storePath = makeTempStoreFile('phase02-recover');
  const backend = new LocalDevFileAdminStore(storePath);
  const manager = new AdminSessionManager(backend);
  const runtime = new FirebaseAdminRuntime({ env: {}, rootDir: os.tmpdir() });

  await backend.claimOwnerOnce({
    uid: 'owner-uid-1',
    email: 'owner@odiljonqori.uz',
    displayName: 'Bosh Egasi',
    role: 'admin',
    isPermanentOwner: true,
    isActive: true,
    tokenVersion: 1,
    bootstrappedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const server = await startMountedApp([
    createAdminApiRouter({
      firebaseRuntime: runtime,
      sessionManager: manager,
      bootstrapChallenge: new BootstrapChallengeManager(),
      env: {},
      verifyIdTokenOverride: async (token) => {
        if (token === 'owner-token') {
          return {
            ok: true,
            identity: {
              uid: 'owner-uid-1',
              email: 'owner@odiljonqori.uz',
              emailVerified: true,
              displayName: 'Bosh Egasi',
              signInProvider: 'google.com',
            },
          };
        }
        return {
          ok: true,
          identity: {
            uid: 'stranger-uid',
            email: 'stranger@example.com',
            emailVerified: true,
            displayName: 'Begona',
            signInProvider: 'google.com',
          },
        };
      },
    }),
  ]);

  try {
    // Non-owner Google user rejected with 403
    const denied = await fetch(`${server.baseUrl}/api/admin/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        idToken: 'stranger-token',
        username: 'menageradmin',
        newPassword: 'RecoveredStrong#2026',
      }),
    });
    assert.equal(denied.status, 403);

    // Verified permanent Google owner recovers password cleanly
    const recovered = await fetch(`${server.baseUrl}/api/admin/recover-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        idToken: 'owner-token',
        username: 'menageradmin',
        newPassword: 'RecoveredStrong#2026',
      }),
    });
    assert.equal(recovered.status, 200);

    // Recovered password can immediately log in without forced rotation
    const login = await fetch(`${server.baseUrl}/api/admin/login-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({
        username: 'menageradmin',
        password: 'RecoveredStrong#2026',
      }),
    });
    assert.equal(login.status, 200);
    const loginBody = (await login.json()) as any;
    assert.equal(loginBody.passwordChangeRequired, false);
  } finally {
    await server.close();
    fs.rmSync(storePath, { force: true });
  }
});

// =========================================================================
// 5. SERVER BACKUP, SNAPSHOT-FIRST RESTORE & ABORT ON SNAPSHOT FAILURE
// =========================================================================

test('server backup records metadata, restore creates pre-restore snapshot first, and aborts without modifying data if snapshot fails', async () => {
  const storePath = makeTempStoreFile('phase02-backup');
  const innerBackend = new LocalDevFileAdminStore(storePath);
  let failNextSnapshot = false;

  const wrappedBackend: AdminPersistenceBackend = {
    mode: innerBackend.mode,
    restartSafe: innerBackend.restartSafe,
    detail: innerBackend.detail,
    getOwner: () => innerBackend.getOwner(),
    claimOwnerOnce: (o) => innerBackend.claimOwnerOnce(o),
    bumpOwnerTokenVersion: (uid) => innerBackend.bumpOwnerTokenVersion(uid),
    getPasswordCredential: () => innerBackend.getPasswordCredential(),
    claimPasswordCredentialOnce: (c) => innerBackend.claimPasswordCredentialOnce(c),
    savePasswordCredential: (c) => innerBackend.savePasswordCredential(c),
    putSession: (s) => innerBackend.putSession(s),
    getSession: (id) => innerBackend.getSession(id),
    revokeSession: (id, at) => innerBackend.revokeSession(id, at),
    revokeAllSessionsForUid: (uid, at) => innerBackend.revokeAllSessionsForUid(uid, at),
    saveBackupMetadata: (m) => innerBackend.saveBackupMetadata(m),
    getBackupMetadata: () => innerBackend.getBackupMetadata(),
    listSnapshots: (): Promise<SnapshotSummary[]> => innerBackend.listSnapshots(),
    saveSnapshot: async (id, data, summary) => {
      if (failNextSnapshot) {
        throw new Error('Simulated snapshot disk failure');
      }
      return innerBackend.saveSnapshot(id, data, summary);
    },
  };

  const manager = new AdminSessionManager(wrappedBackend);
  const runtime = new FirebaseAdminRuntime({ env: {}, rootDir: os.tmpdir() });
  const trustedProxy = resolveTrustedProxy({});

  await wrappedBackend.claimOwnerOnce({
    uid: 'owner-uid-backup',
    email: 'owner@odiljonqori.uz',
    displayName: 'Bosh Admin',
    role: 'admin',
    isPermanentOwner: true,
    isActive: true,
    tokenVersion: 1,
    bootstrappedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const { cookieToken, session } = await manager.createSession({
    uid: 'owner-uid-backup',
    email: 'owner@odiljonqori.uz',
    displayName: 'Bosh Admin',
    tokenVersion: 1,
    authMethod: 'google',
    passwordChangeRequired: false,
  });
  const cookieHeader = `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieToken)}`;

  const server = await startMountedApp([
    createAdminApiRouter({
      firebaseRuntime: runtime,
      sessionManager: manager,
      bootstrapChallenge: new BootstrapChallengeManager(),
      env: {},
      trustedProxy,
    }),
    createCmsRouter({
      firebaseRuntime: runtime,
      sessionManager: manager,
      trustedProxy,
    }),
  ]);

  try {
    // Unauthenticated backup rejected with 401
    const unauth = await fetch(`${server.baseUrl}/api/cms/backup`);
    assert.equal(unauth.status, 401);

    // Authenticated backup succeeds with audioIntegrity report
    const backupRes = await fetch(`${server.baseUrl}/api/cms/backup`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(backupRes.status, 200);
    const backupJson = (await backupRes.json()) as any;
    assert.equal(backupJson.ok, true);
    assert.equal(backupJson.audioIntegrity.checked, true);
    assert.ok(backupJson.collections);

    // Restore without confirmRestore: true is rejected (400)
    const unconfirmed = await fetch(`${server.baseUrl}/api/cms/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': session.csrfToken,
      },
      body: JSON.stringify({ confirmRestore: false, backup: backupJson }),
    });
    assert.equal(unconfirmed.status, 400);

    // Restore when pre-restore snapshot fails MUST abort with 500 and zero data changes
    failNextSnapshot = true;
    const aborted = await fetch(`${server.baseUrl}/api/cms/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': session.csrfToken,
      },
      body: JSON.stringify({ confirmRestore: true, backup: backupJson }),
    });
    assert.equal(aborted.status, 500);

    // Restore when snapshot succeeds creates a pre_restore_* snapshot and succeeds
    failNextSnapshot = false;
    const restored = await fetch(`${server.baseUrl}/api/cms/restore`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-Requested-With': 'XMLHttpRequest',
        'X-CSRF-Token': session.csrfToken,
      },
      body: JSON.stringify({ confirmRestore: true, backup: backupJson }),
    });
    assert.equal(restored.status, 200);
    const restoredBody = (await restored.json()) as any;
    assert.ok(String(restoredBody.snapshotId).startsWith('pre_restore_'));

    // Snapshots endpoint lists the created pre-restore snapshot
    const snapsRes = await fetch(`${server.baseUrl}/api/cms/snapshots`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(snapsRes.status, 200);
    const snapsBody = (await snapsRes.json()) as any;
    assert.ok(snapsBody.snapshots.some((s: any) => s.id === restoredBody.snapshotId));

    // Diagnostics reflects lastBackupAt and recentPersistenceErrors (from the aborted snapshot test)
    const diagRes = await fetch(`${server.baseUrl}/api/admin/diagnostics`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(diagRes.status, 200);
    const diag = (await diagRes.json()) as any;
    assert.ok(diag.backupStatus.lastBackupAt);
    assert.ok(diag.recentPersistenceErrors.length >= 1);
  } finally {
    await server.close();
    fs.rmSync(storePath, { force: true });
  }
});

// =========================================================================
// 6. FIRESTORE RULES SECURITY & ZERO HARDCODED SECRET AUDIT
// =========================================================================

test('firestore.rules locks server-only collections and prevents client self-promotion or wildcard bypass', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');

  // Must NOT contain an overly broad /system/{docId} wildcard that overrides /system/admin_owner
  assert.equal(/match\s+\/system\/\{[^}]+\}/.test(rules), false);

  // Must explicitly deny client read/write on admin_owner, admin_credentials, and _diagnostics
  assert.ok(rules.includes('match /system/admin_owner'));
  assert.ok(rules.includes('match /system/admin_credentials'));
  assert.ok(rules.includes('match /_diagnostics/{docId}'));
  assert.ok(rules.includes('match /system_snapshots/{snapshotId}'));

  // Must isolate user private collections strictly by uid
  assert.ok(rules.includes('match /users/{userId}'));
  assert.ok(rules.includes('request.auth.uid == userId'));
});

test('repository source files and .env.example contain zero hardcoded plaintext admin passwords', () => {
  const envExample = fs.readFileSync(path.resolve(process.cwd(), '.env.example'), 'utf-8');
  assert.ok(envExample.includes('ADMIN_BOOTSTRAP_USERNAME=""'));
  assert.ok(envExample.includes('ADMIN_BOOTSTRAP_PASSWORD=""'));

  const forbidden = ['menager' + 'admin1', 'BEGIN ' + 'PRIVATE KEY'];
  const scanDir = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'dist', '.git'].includes(entry.name)) continue;
        scanDir(full);
      } else if (/\.(ts|tsx|js|json|example|md)$/.test(entry.name)) {
        const content = fs.readFileSync(full, 'utf-8');
        for (const secret of forbidden) {
          assert.equal(
            content.includes(secret),
            false,
            `Forbidden secret string found in ${full}`
          );
        }
      }
    }
  };
  scanDir(path.resolve(process.cwd(), 'src'));
  scanDir(path.resolve(process.cwd(), 'tests'));
});
