/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Persistent Restart-Safe Admin Owner & Session Store
 *
 * Eliminates static session signing secrets and insecure post-logout session re-registration.
 * Uses cryptographically random opaque sessions (`sid.secret`, storing only `sha256(secret)`),
 * persistent revocation records, and global `tokenVersion` invalidation.
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Firestore } from 'firebase-admin/firestore';
import { sha256Hex, timingSafeStringEqual } from './security';

export const SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface PermanentAdminOwnerRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'admin';
  isPermanentOwner: true;
  isActive: boolean;
  tokenVersion: number;
  bootstrappedAt: string;
  updatedAt: string;
}

export interface StoredAdminSession {
  sid: string;
  secretHash: string;
  csrfToken: string;
  uid: string;
  email: string;
  displayName: string;
  role: 'admin';
  tokenVersion: number;
  status: 'active' | 'revoked';
  createdAt: number;
  expiresAt: number;
  revokedAt?: number;
}

export interface AdminPersistenceBackend {
  readonly mode: 'firestore' | 'local-dev-file' | 'cloud-fail-closed-memory';
  readonly restartSafe: boolean;
  readonly detail: string;

  getOwner(): Promise<PermanentAdminOwnerRecord | null>;
  /**
   * Atomically claims the single permanent owner ONLY if no owner exists yet.
   * Returns `{ created: false }` if an owner already exists (prevents race/double bootstrap).
   */
  claimOwnerOnce(owner: PermanentAdminOwnerRecord): Promise<{ created: boolean; existing?: PermanentAdminOwnerRecord }>;
  bumpOwnerTokenVersion(uid: string): Promise<number>;

  putSession(session: StoredAdminSession): Promise<void>;
  getSession(sid: string): Promise<StoredAdminSession | null>;
  revokeSession(sid: string, revokedAt: number): Promise<void>;
  revokeAllSessionsForUid(uid: string, revokedAt: number): Promise<number>;
}

/**
 * Primary production backend: Google Cloud Firestore (`system/admin_owner`, `admins/{uid}`, `admin_sessions/{sid}`).
 * Survives Cloud Run instance restarts, cold starts, and horizontal multi-instance scaling.
 */
export class FirestoreAdminStore implements AdminPersistenceBackend {
  readonly mode = 'firestore' as const;
  readonly restartSafe = true;
  readonly detail =
    'Sessiyalar va bekor qilish (revocation) Firestore `admin_sessions` kolleksiyasida doimiy saqlanadi (Cloud Run restartlariga chidamli).';

  constructor(private readonly db: Firestore) {}

  async getOwner(): Promise<PermanentAdminOwnerRecord | null> {
    const snap = await this.db.collection('system').doc('admin_owner').get();
    if (!snap.exists) return null;
    const data = snap.data() as PermanentAdminOwnerRecord | undefined;
    if (!data || !data.uid || !data.email) return null;
    return data;
  }

  async claimOwnerOnce(
    owner: PermanentAdminOwnerRecord
  ): Promise<{ created: boolean; existing?: PermanentAdminOwnerRecord }> {
    const ownerPtrRef = this.db.collection('system').doc('admin_owner');
    const adminDocRef = this.db.collection('admins').doc(owner.uid);

    return this.db.runTransaction(async (tx) => {
      const existingSnap = await tx.get(ownerPtrRef);
      if (existingSnap.exists) {
        return {
          created: false,
          existing: existingSnap.data() as PermanentAdminOwnerRecord,
        };
      }

      tx.set(ownerPtrRef, owner);
      tx.set(adminDocRef, {
        uid: owner.uid,
        email: owner.email,
        displayName: owner.displayName,
        role: 'admin',
        isPermanentOwner: true,
        isActive: true,
        tokenVersion: owner.tokenVersion,
        bootstrappedAt: owner.bootstrappedAt,
        updatedAt: owner.updatedAt,
      });

      return { created: true };
    });
  }

  async bumpOwnerTokenVersion(uid: string): Promise<number> {
    const ownerPtrRef = this.db.collection('system').doc('admin_owner');
    const adminDocRef = this.db.collection('admins').doc(uid);
    const nowIso = new Date().toISOString();

    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ownerPtrRef);
      if (!snap.exists) return 1;
      const data = snap.data() as PermanentAdminOwnerRecord;
      const nextVersion = (Number(data.tokenVersion) || 1) + 1;
      tx.set(ownerPtrRef, { tokenVersion: nextVersion, updatedAt: nowIso }, { merge: true });
      tx.set(adminDocRef, { tokenVersion: nextVersion, updatedAt: nowIso }, { merge: true });
      return nextVersion;
    });
  }

  async putSession(session: StoredAdminSession): Promise<void> {
    await this.db.collection('admin_sessions').doc(session.sid).set(session);
  }

  async getSession(sid: string): Promise<StoredAdminSession | null> {
    const snap = await this.db.collection('admin_sessions').doc(sid).get();
    if (!snap.exists) return null;
    return snap.data() as StoredAdminSession;
  }

  async revokeSession(sid: string, revokedAt: number): Promise<void> {
    const ref = this.db.collection('admin_sessions').doc(sid);
    await ref.set(
      {
        sid,
        status: 'revoked',
        revokedAt,
      },
      { merge: true }
    );
  }

  async revokeAllSessionsForUid(uid: string, revokedAt: number): Promise<number> {
    const snap = await this.db
      .collection('admin_sessions')
      .where('uid', '==', uid)
      .where('status', '==', 'active')
      .get();

    if (snap.empty) return 0;

    const batch = this.db.batch();
    snap.docs.forEach((docSnap) => {
      batch.set(
        docSnap.ref,
        {
          status: 'revoked',
          revokedAt,
        },
        { merge: true }
      );
    });
    await batch.commit();
    return snap.size;
  }
}

interface LocalDevStoreSchema {
  owner: PermanentAdminOwnerRecord | null;
  sessions: Record<string, StoredAdminSession>;
}

/**
 * Local-development-only persistent fallback stored strictly outside the repository (`os.tmpdir()`, mode 0600).
 * Ensures local development and restart-survival tests work without production credentials.
 */
export class LocalDevFileAdminStore implements AdminPersistenceBackend {
  readonly mode = 'local-dev-file' as const;
  readonly restartSafe = true;
  readonly detail: string;
  private readonly filePath: string;

  constructor(filePath?: string) {
    this.filePath =
      filePath || path.join(os.tmpdir(), 'odiljon-qori-dev-admin-store.json');
    this.detail =
      'Lokal ishlab chiqish rejimi: sessiyalar va bekor qilish holati vaqtinchalik mahalliy faylda (repo tashqarisida, 0600) saqlanadi.';
  }

  private readState(): LocalDevStoreSchema {
    try {
      if (!fs.existsSync(this.filePath)) {
        return { owner: null, sessions: {} };
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as LocalDevStoreSchema;
      return {
        owner: parsed?.owner ?? null,
        sessions: parsed?.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      };
    } catch {
      return { owner: null, sessions: {} };
    }
  }

  private writeState(state: LocalDevStoreSchema): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const tmp = `${this.filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  async getOwner(): Promise<PermanentAdminOwnerRecord | null> {
    return this.readState().owner;
  }

  async claimOwnerOnce(
    owner: PermanentAdminOwnerRecord
  ): Promise<{ created: boolean; existing?: PermanentAdminOwnerRecord }> {
    const state = this.readState();
    if (state.owner) {
      return { created: false, existing: state.owner };
    }
    state.owner = owner;
    this.writeState(state);
    return { created: true };
  }

  async bumpOwnerTokenVersion(uid: string): Promise<number> {
    const state = this.readState();
    if (!state.owner || state.owner.uid !== uid) return 1;
    state.owner.tokenVersion = (state.owner.tokenVersion || 1) + 1;
    state.owner.updatedAt = new Date().toISOString();
    this.writeState(state);
    return state.owner.tokenVersion;
  }

  async putSession(session: StoredAdminSession): Promise<void> {
    const state = this.readState();
    state.sessions[session.sid] = session;
    this.writeState(state);
  }

  async getSession(sid: string): Promise<StoredAdminSession | null> {
    const state = this.readState();
    return state.sessions[sid] ?? null;
  }

  async revokeSession(sid: string, revokedAt: number): Promise<void> {
    const state = this.readState();
    const existing = state.sessions[sid];
    if (existing) {
      existing.status = 'revoked';
      existing.revokedAt = revokedAt;
    } else {
      state.sessions[sid] = {
        sid,
        secretHash: '',
        csrfToken: '',
        uid: '',
        email: '',
        displayName: '',
        role: 'admin',
        tokenVersion: 0,
        status: 'revoked',
        createdAt: revokedAt,
        expiresAt: revokedAt,
        revokedAt,
      };
    }
    this.writeState(state);
  }

  async revokeAllSessionsForUid(uid: string, revokedAt: number): Promise<number> {
    const state = this.readState();
    let count = 0;
    for (const session of Object.values(state.sessions)) {
      if (session.uid === uid && session.status === 'active') {
        session.status = 'revoked';
        session.revokedAt = revokedAt;
        count += 1;
      }
    }
    this.writeState(state);
    return count;
  }
}

/**
 * Cloud Run fail-closed fallback used ONLY when Firestore Admin IAM (`roles/datastore.user`)
 * has not yet been granted.
 * CRITICAL: Never re-registers unknown session tokens. After a Cloud Run restart,
 * all prior tokens are immediately rejected (fail-closed) rather than resurrected.
 */
export class FailClosedCloudMemoryStore implements AdminPersistenceBackend {
  readonly mode = 'cloud-fail-closed-memory' as const;
  readonly restartSafe = false;
  readonly detail =
    "Firestore Admin IAM ('roles/datastore.user') yetishmaganligi sababli fail-closed vaqtinchalik xotira ishlamoqda: bekor qilingan sessiyalar qayta tiklanmaydi va Cloud Run qayta ishga tushganda barcha eski sessiyalar avtomatik rad etiladi.";

  private owner: PermanentAdminOwnerRecord | null = null;
  private readonly sessions = new Map<string, StoredAdminSession>();

  async getOwner(): Promise<PermanentAdminOwnerRecord | null> {
    return this.owner ? { ...this.owner } : null;
  }

  async claimOwnerOnce(
    owner: PermanentAdminOwnerRecord
  ): Promise<{ created: boolean; existing?: PermanentAdminOwnerRecord }> {
    if (this.owner) {
      return { created: false, existing: { ...this.owner } };
    }
    this.owner = { ...owner };
    return { created: true };
  }

  async bumpOwnerTokenVersion(uid: string): Promise<number> {
    if (!this.owner || this.owner.uid !== uid) return 1;
    this.owner.tokenVersion += 1;
    this.owner.updatedAt = new Date().toISOString();
    return this.owner.tokenVersion;
  }

  async putSession(session: StoredAdminSession): Promise<void> {
    this.sessions.set(session.sid, { ...session });
  }

  async getSession(sid: string): Promise<StoredAdminSession | null> {
    const s = this.sessions.get(sid);
    return s ? { ...s } : null;
  }

  async revokeSession(sid: string, revokedAt: number): Promise<void> {
    const existing = this.sessions.get(sid);
    if (existing) {
      existing.status = 'revoked';
      existing.revokedAt = revokedAt;
    } else {
      this.sessions.set(sid, {
        sid,
        secretHash: '',
        csrfToken: '',
        uid: '',
        email: '',
        displayName: '',
        role: 'admin',
        tokenVersion: 0,
        status: 'revoked',
        createdAt: revokedAt,
        expiresAt: revokedAt,
        revokedAt,
      });
    }
  }

  async revokeAllSessionsForUid(uid: string, revokedAt: number): Promise<number> {
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.uid === uid && s.status === 'active') {
        s.status = 'revoked';
        s.revokedAt = revokedAt;
        count += 1;
      }
    }
    return count;
  }
}

export interface VerifiedSessionResult {
  valid: boolean;
  reason?: 'missing' | 'malformed' | 'not_found' | 'revoked' | 'expired' | 'version_mismatch' | 'secret_mismatch' | 'owner_inactive';
  session?: StoredAdminSession;
}

/**
 * High-level Session Manager wrapping a pluggable `AdminPersistenceBackend`.
 * - Zero static session signing secret required (opaque high-entropy `sid.secret` tokens).
 * - Never re-registers unknown or revoked sessions.
 * - Verifies `status === 'active'`, `now < expiresAt`, constant-time `sha256(secret)`,
 *   and `session.tokenVersion === owner.tokenVersion`.
 */
export class AdminSessionManager {
  constructor(
    private backend: AdminPersistenceBackend,
    private readonly sessionDurationMs = SESSION_DURATION_MS
  ) {}

  getBackend(): AdminPersistenceBackend {
    return this.backend;
  }

  setBackend(next: AdminPersistenceBackend): void {
    this.backend = next;
  }

  async createSession(owner: PermanentAdminOwnerRecord, now = Date.now()): Promise<{
    cookieToken: string;
    session: StoredAdminSession;
  }> {
    const sid = crypto.randomBytes(24).toString('hex');
    const secret = crypto.randomBytes(32).toString('base64url');
    const csrfToken = crypto.randomBytes(24).toString('base64url');

    const session: StoredAdminSession = {
      sid,
      secretHash: sha256Hex(secret),
      csrfToken,
      uid: owner.uid,
      email: owner.email,
      displayName: owner.displayName,
      role: 'admin',
      tokenVersion: owner.tokenVersion,
      status: 'active',
      createdAt: now,
      expiresAt: now + this.sessionDurationMs,
    };

    await this.backend.putSession(session);
    return {
      cookieToken: `${sid}.${secret}`,
      session,
    };
  }

  parseCookieToken(cookieToken: string | null | undefined): { sid: string; secret: string } | null {
    if (!cookieToken || typeof cookieToken !== 'string') return null;
    const dotIndex = cookieToken.indexOf('.');
    if (dotIndex <= 0 || dotIndex !== cookieToken.lastIndexOf('.')) return null;
    const sid = cookieToken.slice(0, dotIndex).trim();
    const secret = cookieToken.slice(dotIndex + 1).trim();
    if (!/^[a-f0-9]{48}$/.test(sid) || secret.length < 24) return null;
    return { sid, secret };
  }

  async verifyCookieToken(
    cookieToken: string | null | undefined,
    now = Date.now()
  ): Promise<VerifiedSessionResult> {
    if (!cookieToken) {
      return { valid: false, reason: 'missing' };
    }

    const parsed = this.parseCookieToken(cookieToken);
    if (!parsed) {
      return { valid: false, reason: 'malformed' };
    }

    const stored = await this.backend.getSession(parsed.sid);
    // CRITICAL SECURITY INVARIANT: Never re-register an unknown session!
    if (!stored) {
      return { valid: false, reason: 'not_found' };
    }

    if (stored.status !== 'active') {
      return { valid: false, reason: 'revoked' };
    }

    if (now >= stored.expiresAt) {
      await this.backend.revokeSession(stored.sid, now).catch(() => {});
      return { valid: false, reason: 'expired' };
    }

    const providedHash = sha256Hex(parsed.secret);
    if (!stored.secretHash || !timingSafeStringEqual(providedHash, stored.secretHash)) {
      return { valid: false, reason: 'secret_mismatch' };
    }

    const owner = await this.backend.getOwner();
    if (!owner || !owner.isActive || owner.uid !== stored.uid) {
      return { valid: false, reason: 'owner_inactive' };
    }

    if (stored.tokenVersion !== owner.tokenVersion) {
      return { valid: false, reason: 'version_mismatch' };
    }

    return { valid: true, session: stored };
  }

  async revokeCookieToken(cookieToken: string | null | undefined, now = Date.now()): Promise<{
    revoked: boolean;
    uid?: string;
    sid?: string;
  }> {
    const parsed = this.parseCookieToken(cookieToken);
    if (!parsed) return { revoked: false };

    const stored = await this.backend.getSession(parsed.sid);
    await this.backend.revokeSession(parsed.sid, now);

    return {
      revoked: true,
      uid: stored?.uid,
      sid: parsed.sid,
    };
  }

  async revokeAllForOwner(uid: string, now = Date.now()): Promise<{
    newTokenVersion: number;
    revokedCount: number;
  }> {
    const newTokenVersion = await this.backend.bumpOwnerTokenVersion(uid);
    const revokedCount = await this.backend.revokeAllSessionsForUid(uid, now);
    return { newTokenVersion, revokedCount };
  }
}
