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

export interface AdminPasswordCredential {
  username: string;
  passwordHash: string;
  mustChangePassword: boolean;
  ownerUid: string;
  ownerEmail: string;
  tokenVersion: number;
  createdAt: string;
  passwordUpdatedAt: string;
  updatedAt: string;
}

export interface BackupMetadataRecord {
  lastBackupAt: string;
  lastBackupBy: string;
  persistenceMode: string;
  collectionsSummary: Record<string, number>;
  audioIntegrityWarnings: number;
}

export interface PersistenceErrorRecord {
  timestamp: string;
  operation: string;
  path: string;
  message: string;
}

export interface SnapshotSummary {
  id: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  counts: Record<string, number>;
}

export interface StoredAdminSession {
  sid: string;
  secretHash: string;
  csrfToken: string;
  uid: string;
  email: string;
  displayName: string;
  username?: string;
  authMethod?: 'google' | 'password';
  passwordChangeRequired?: boolean;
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
  claimOwnerOnce(owner: PermanentAdminOwnerRecord): Promise<{ created: boolean; existing?: PermanentAdminOwnerRecord }>;
  bumpOwnerTokenVersion(uid: string): Promise<number>;

  getPasswordCredential(): Promise<AdminPasswordCredential | null>;
  claimPasswordCredentialOnce(
    cred: AdminPasswordCredential
  ): Promise<{ created: boolean; existing?: AdminPasswordCredential }>;
  savePasswordCredential(cred: AdminPasswordCredential): Promise<void>;

  getBackupMetadata(): Promise<BackupMetadataRecord | null>;
  saveBackupMetadata(meta: BackupMetadataRecord): Promise<void>;

  saveSnapshot(id: string, payload: Record<string, unknown>, summary: SnapshotSummary): Promise<void>;
  listSnapshots(): Promise<SnapshotSummary[]>;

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

  async getPasswordCredential(): Promise<AdminPasswordCredential | null> {
    const snap = await this.db.collection('system').doc('admin_credentials').get();
    if (!snap.exists) return null;
    const data = snap.data() as AdminPasswordCredential | undefined;
    if (!data || !data.username || !data.passwordHash) return null;
    return data;
  }

  async claimPasswordCredentialOnce(
    cred: AdminPasswordCredential
  ): Promise<{ created: boolean; existing?: AdminPasswordCredential }> {
    const ref = this.db.collection('system').doc('admin_credentials');
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) {
        return { created: false, existing: snap.data() as AdminPasswordCredential };
      }
      tx.set(ref, cred);
      return { created: true };
    });
  }

  async savePasswordCredential(cred: AdminPasswordCredential): Promise<void> {
    await this.db.collection('system').doc('admin_credentials').set(cred, { merge: true });
  }

  async getBackupMetadata(): Promise<BackupMetadataRecord | null> {
    const snap = await this.db.collection('system').doc('backup_metadata').get();
    if (!snap.exists) return null;
    return snap.data() as BackupMetadataRecord;
  }

  async saveBackupMetadata(meta: BackupMetadataRecord): Promise<void> {
    await this.db.collection('system').doc('backup_metadata').set(meta, { merge: true });
  }

  async saveSnapshot(
    id: string,
    payload: Record<string, unknown>,
    summary: SnapshotSummary
  ): Promise<void> {
    await this.db.collection('system_snapshots').doc(id).set({
      ...summary,
      payload,
    });
  }

  async listSnapshots(): Promise<SnapshotSummary[]> {
    const snap = await this.db
      .collection('system_snapshots')
      .orderBy('createdAt', 'desc')
      .limit(20)
      .get();
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        createdAt: String(data.createdAt || ''),
        createdBy: String(data.createdBy || ''),
        reason: String(data.reason || ''),
        counts: (data.counts as Record<string, number>) || {},
      };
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
  passwordCredential: AdminPasswordCredential | null;
  backupMetadata: BackupMetadataRecord | null;
  snapshots: Array<SnapshotSummary & { payload?: Record<string, unknown> }>;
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
        return {
          owner: null,
          passwordCredential: null,
          backupMetadata: null,
          snapshots: [],
          sessions: {},
        };
      }
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LocalDevStoreSchema>;
      return {
        owner: parsed?.owner ?? null,
        passwordCredential: parsed?.passwordCredential ?? null,
        backupMetadata: parsed?.backupMetadata ?? null,
        snapshots: Array.isArray(parsed?.snapshots) ? parsed.snapshots : [],
        sessions: parsed?.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      };
    } catch {
      return {
        owner: null,
        passwordCredential: null,
        backupMetadata: null,
        snapshots: [],
        sessions: {},
      };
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
    let nextVersion = 2;
    if (state.owner && state.owner.uid === uid) {
      state.owner.tokenVersion = (state.owner.tokenVersion || 1) + 1;
      state.owner.updatedAt = new Date().toISOString();
      nextVersion = state.owner.tokenVersion;
    }
    if (state.passwordCredential && state.passwordCredential.ownerUid === uid) {
      state.passwordCredential.tokenVersion = Math.max(
        nextVersion,
        (state.passwordCredential.tokenVersion || 1) + 1
      );
      state.passwordCredential.updatedAt = new Date().toISOString();
      nextVersion = state.passwordCredential.tokenVersion;
    }
    this.writeState(state);
    return nextVersion;
  }

  async getPasswordCredential(): Promise<AdminPasswordCredential | null> {
    return this.readState().passwordCredential;
  }

  async claimPasswordCredentialOnce(
    cred: AdminPasswordCredential
  ): Promise<{ created: boolean; existing?: AdminPasswordCredential }> {
    const state = this.readState();
    if (state.passwordCredential) {
      return { created: false, existing: state.passwordCredential };
    }
    state.passwordCredential = cred;
    this.writeState(state);
    return { created: true };
  }

  async savePasswordCredential(cred: AdminPasswordCredential): Promise<void> {
    const state = this.readState();
    state.passwordCredential = cred;
    this.writeState(state);
  }

  async getBackupMetadata(): Promise<BackupMetadataRecord | null> {
    return this.readState().backupMetadata;
  }

  async saveBackupMetadata(meta: BackupMetadataRecord): Promise<void> {
    const state = this.readState();
    state.backupMetadata = meta;
    this.writeState(state);
  }

  async saveSnapshot(
    id: string,
    payload: Record<string, unknown>,
    summary: SnapshotSummary
  ): Promise<void> {
    const state = this.readState();
    state.snapshots = [{ ...summary, id, payload }, ...state.snapshots].slice(0, 20);
    this.writeState(state);
  }

  async listSnapshots(): Promise<SnapshotSummary[]> {
    return this.readState().snapshots.map(({ payload: _p, ...summary }) => summary);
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
  private passwordCredential: AdminPasswordCredential | null = null;
  private backupMetadata: BackupMetadataRecord | null = null;
  private snapshots: Array<SnapshotSummary & { payload?: Record<string, unknown> }> = [];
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
    let next = 2;
    if (this.owner && this.owner.uid === uid) {
      this.owner.tokenVersion += 1;
      this.owner.updatedAt = new Date().toISOString();
      next = this.owner.tokenVersion;
    }
    if (this.passwordCredential && this.passwordCredential.ownerUid === uid) {
      this.passwordCredential.tokenVersion = Math.max(
        next,
        (this.passwordCredential.tokenVersion || 1) + 1
      );
      this.passwordCredential.updatedAt = new Date().toISOString();
      next = this.passwordCredential.tokenVersion;
    }
    return next;
  }

  async getPasswordCredential(): Promise<AdminPasswordCredential | null> {
    return this.passwordCredential ? { ...this.passwordCredential } : null;
  }

  async claimPasswordCredentialOnce(
    cred: AdminPasswordCredential
  ): Promise<{ created: boolean; existing?: AdminPasswordCredential }> {
    if (this.passwordCredential) {
      return { created: false, existing: { ...this.passwordCredential } };
    }
    this.passwordCredential = { ...cred };
    return { created: true };
  }

  async savePasswordCredential(cred: AdminPasswordCredential): Promise<void> {
    this.passwordCredential = { ...cred };
  }

  async getBackupMetadata(): Promise<BackupMetadataRecord | null> {
    return this.backupMetadata ? { ...this.backupMetadata } : null;
  }

  async saveBackupMetadata(meta: BackupMetadataRecord): Promise<void> {
    this.backupMetadata = { ...meta };
  }

  async saveSnapshot(
    id: string,
    payload: Record<string, unknown>,
    summary: SnapshotSummary
  ): Promise<void> {
    this.snapshots = [{ ...summary, id, payload }, ...this.snapshots].slice(0, 20);
  }

  async listSnapshots(): Promise<SnapshotSummary[]> {
    return this.snapshots.map(({ payload: _p, ...summary }) => summary);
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

  private readonly recentErrors: PersistenceErrorRecord[] = [];

  recordPersistenceError(operation: string, path: string, message: string): void {
    this.recentErrors.unshift({
      timestamp: new Date().toISOString(),
      operation,
      path,
      message: message.slice(0, 260),
    });
    if (this.recentErrors.length > 20) {
      this.recentErrors.length = 20;
    }
  }

  getRecentPersistenceErrors(): PersistenceErrorRecord[] {
    return [...this.recentErrors];
  }

  async createSession(
    owner: Pick<PermanentAdminOwnerRecord, 'uid' | 'email' | 'displayName' | 'tokenVersion'> & {
      username?: string;
      authMethod?: 'google' | 'password';
      passwordChangeRequired?: boolean;
    },
    now = Date.now()
  ): Promise<{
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
      username: owner.username,
      authMethod: owner.authMethod || 'google',
      passwordChangeRequired: Boolean(owner.passwordChangeRequired),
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

    // Verify active owner OR active password credential & matching tokenVersion
    const [owner, passwordCred] = await Promise.all([
      this.backend.getOwner(),
      this.backend.getPasswordCredential(),
    ]);

    const matchesOwner = Boolean(owner && owner.isActive && owner.uid === stored.uid);
    const matchesPasswordAdmin = Boolean(
      passwordCred && passwordCred.ownerUid === stored.uid
    );

    if (!matchesOwner && !matchesPasswordAdmin) {
      return { valid: false, reason: 'owner_inactive' };
    }

    const expectedVersion = Math.max(
      matchesOwner ? Number(owner?.tokenVersion || 1) : 1,
      matchesPasswordAdmin ? Number(passwordCred?.tokenVersion || 1) : 1
    );

    if (stored.tokenVersion !== expectedVersion) {
      return { valid: false, reason: 'version_mismatch' };
    }

    // Reflect live mustChangePassword state dynamically
    const effectiveSession: StoredAdminSession = {
      ...stored,
      passwordChangeRequired:
        stored.authMethod === 'password'
          ? Boolean(passwordCred?.mustChangePassword)
          : Boolean(stored.passwordChangeRequired),
    };

    return { valid: true, session: effectiveSession };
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
