/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Zero-Secrets Google Identity Admin Authentication Client
 *
 * - Authenticates the single permanent owner via Firebase Authentication (Google Sign-In).
 * - Uses HttpOnly, Secure, SameSite=None; Partitioned session cookies managed by the server.
 * - Zero passwords, zero session tokens in localStorage or sessionStorage.
 * - Holds CSRF token strictly in JS memory for state-changing requests.
 */

import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { auth, isFirebaseActive, syncServerFirebaseConfig } from './firebase';

export interface VerifiedAdminIdentity {
  uid: string;
  email: string;
  username?: string;
  displayName: string;
  role: 'admin';
  authMethod?: 'google' | 'password';
  passwordChangeRequired?: boolean;
  isActive: boolean;
  expiresAt: number;
  claimsApplied?: boolean;
  claimsDiagnostic?: string;
}

export interface AdminAuthStatus {
  authProvider: 'firebase-google';
  firebaseConfigured: boolean;
  configSource: 'adc-discovery' | 'applet-config' | 'environment' | 'none';
  ownerConfigured: boolean;
  passwordAuthConfigured?: boolean;
  envBootstrapAvailable?: boolean;
  passwordRotationRequired?: boolean;
  persistenceMode?: 'firestore' | 'local-dev-file' | 'cloud-fail-closed-memory';
  restartSafe?: boolean;
  bootstrapRequired: boolean;
  bootstrapMethod: 'owner_email' | 'bootstrap_code' | 'locked';
  discoveryMessage?: string;
}

export interface AdminLoginResult {
  authenticated: boolean;
  bootstrapped?: boolean;
  bootstrapRequired?: boolean;
  passwordSetupRequired?: boolean;
  passwordChangeRequired?: boolean;
  admin?: VerifiedAdminIdentity;
  error?: string;
  message?: string;
}

export interface AdminSessionCheckResult {
  authenticated: boolean;
  expired?: boolean;
  admin?: VerifiedAdminIdentity;
  error?: string;
}

export interface IamPermissionDiagnosticItem {
  capability: string;
  role: string;
  status: 'ok' | 'missing_permission' | 'unconfigured' | 'error';
  detail: string;
}

export interface AdminServerDiagnostics {
  checkedAt: string;
  lastSuccessfulCheckAt: string | null;
  runtime: {
    environment: 'cloud-run' | 'local-development';
    serviceName: string | null;
    revision: string | null;
    adcAvailable: boolean;
    adcDetail: string;
    serviceAccountStatus: string;
  };
  project: {
    projectId: string | null;
    projectIdSource: string;
    firestoreDatabaseId: string;
    configSource: 'adc-discovery' | 'applet-config' | 'environment' | 'none';
    webAppConfigured: boolean;
    webAppDiscoveryMessage: string;
  };
  services: {
    firebaseAdminSdk: { ok: boolean; detail: string };
    firebaseAuth: { ok: boolean; detail: string };
    firestore: { ok: boolean; detail: string };
    firestoreRead: { ok: boolean; latencyMs?: number; detail: string };
    firestoreWrite: {
      ok: boolean;
      verifiedReadBack?: boolean;
      cleanedUp?: boolean;
      latencyMs?: number;
      detail: string;
    };
    storage: { ok: boolean; detail: string };
  };
  iamPermissions: IamPermissionDiagnosticItem[];
  sessionPersistence: {
    mode: 'firestore' | 'local-dev-file' | 'cloud-fail-closed-memory';
    restartSafe: boolean;
    detail: string;
  };
  backupStatus?: {
    lastBackupAt: string | null;
    lastBackupBy: string | null;
    collectionsSummary: Record<string, number> | null;
    audioIntegrityWarnings: number;
  };
  recentPersistenceErrors?: Array<{
    timestamp: string;
    operation: string;
    path: string;
    message: string;
  }>;
}

// In-memory CSRF token only (never written to localStorage or sessionStorage)
let inMemoryCsrfToken: string | null = null;

function setCsrfToken(token?: string | null): void {
  inMemoryCsrfToken = typeof token === 'string' && token.trim() ? token.trim() : null;
}

export function getAdminCsrfHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (inMemoryCsrfToken) {
    headers['X-CSRF-Token'] = inMemoryCsrfToken;
  }
  return headers;
}

function buildCsrfHeaders(includeJson = false): Record<string, string> {
  return getAdminCsrfHeaders(includeJson);
}

/**
 * Queries minimal public readiness status (whether Firebase Web App is discovered and
 * whether one-time owner bootstrap is still pending).
 */
export async function getAdminAuthStatus(): Promise<AdminAuthStatus> {
  try {
    const resp = await fetch('/api/admin/status', {
      method: 'GET',
      credentials: 'include',
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    return (await resp.json()) as AdminAuthStatus;
  } catch {
    return {
      authProvider: 'firebase-google',
      firebaseConfigured: isFirebaseActive,
      configSource: 'none',
      ownerConfigured: false,
      bootstrapRequired: false,
      bootstrapMethod: 'locked',
      discoveryMessage: 'Server holatini tekshirib bo‘lmadi.',
    };
  }
}

async function acquireVerifiedGoogleIdToken(): Promise<{
  ok: boolean;
  idToken?: string;
  refreshClaims?: () => Promise<void>;
  error?: string;
}> {
  if (!auth || !isFirebaseActive) {
    await syncServerFirebaseConfig();
  }

  if (!auth || !isFirebaseActive) {
    return {
      ok: false,
      error:
        "Firebase Authentication ishga tushmagan. Cloud Run loyihasida Firebase Web App konfiguratsiyasi (ADC discovery yoki muhit parametrlari) mavjudligini tekshiring.",
    };
  }

  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(auth, provider);
    const idToken = await credential.user.getIdToken(true);

    return {
      ok: true,
      idToken,
      refreshClaims: async () => {
        await credential.user.getIdToken(true).catch(() => {});
      },
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/popup-closed-by-user') {
      return { ok: false, error: 'Google kirish oynasi foydalanuvchi tomonidan yopildi.' };
    }
    if (code === 'auth/popup-blocked') {
      return {
        ok: false,
        error: "Brauzer Google kirish oynasini blokladi. Iltimos, ushbu sayt uchun pop-up ruxsatini yoqing.",
      };
    }
    if (code === 'auth/unauthorized-domain') {
      return {
        ok: false,
        error:
          "Ushbu domen Firebase Authentication 'Authorized domains' ro'yxatiga qo'shilmagan. Firebase Console > Authentication > Settings bo'limidan domenni qo'shing.",
      };
    }
    return {
      ok: false,
      error: `Google orqali kirishda xatolik: ${err?.message || code || "Noma'lum xato"}`,
    };
  }
}

/**
 * One-time first-administrator owner bootstrap using verified Google identity.
 * Permanently locks after the single owner is bound.
 */
export async function bootstrapPermanentAdminWithGoogle(
  bootstrapCode?: string
): Promise<AdminLoginResult> {
  const googleAuth = await acquireVerifiedGoogleIdToken();
  if (!googleAuth.ok || !googleAuth.idToken) {
    return { authenticated: false, error: googleAuth.error };
  }

  try {
    const resp = await fetch('/api/admin/bootstrap', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(true),
      body: JSON.stringify({
        idToken: googleAuth.idToken,
        bootstrapCode: bootstrapCode?.trim() || undefined,
      }),
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.authenticated !== true) {
      if (auth?.currentUser) {
        await signOut(auth).catch(() => {});
      }
      return {
        authenticated: false,
        error: data?.error || `Bootstrap rad etildi (HTTP ${resp.status}).`,
      };
    }

    setCsrfToken(data.csrfToken);
    if (googleAuth.refreshClaims) {
      await googleAuth.refreshClaims();
    }

    return {
      authenticated: true,
      bootstrapped: true,
      message: data.message || 'Bosh administrator muvaffaqiyatli biriktirildi.',
      admin: {
        uid: data.admin.uid,
        email: data.admin.email,
        displayName: data.admin.displayName,
        role: 'admin',
        isActive: true,
        expiresAt: data.expiresAt,
        claimsApplied: data.claimsApplied,
        claimsDiagnostic: data.claimsDiagnostic,
      },
    };
  } catch (err: any) {
    return {
      authenticated: false,
      error: `Server bilan aloqa xatoligi: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * Authenticates the already-bound single permanent owner via Google Sign-In.
 * Any non-owner Google account is rejected server-side with 403 Forbidden.
 */
export async function signInAdminWithGoogle(): Promise<AdminLoginResult> {
  const googleAuth = await acquireVerifiedGoogleIdToken();
  if (!googleAuth.ok || !googleAuth.idToken) {
    return { authenticated: false, error: googleAuth.error };
  }

  try {
    const resp = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(true),
      body: JSON.stringify({ idToken: googleAuth.idToken }),
    });

    const data = await resp.json().catch(() => null);

    if (!resp.ok || !data || data.authenticated !== true) {
      if (auth?.currentUser) {
        await signOut(auth).catch(() => {});
      }
      return {
        authenticated: false,
        bootstrapRequired: Boolean(data?.bootstrapRequired),
        error: data?.error || `Kirish rad etildi (HTTP ${resp.status}).`,
      };
    }

    setCsrfToken(data.csrfToken);
    if (googleAuth.refreshClaims) {
      await googleAuth.refreshClaims();
    }

    return {
      authenticated: true,
      passwordChangeRequired: false,
      message: data.message || 'Tizimga muvaffaqiyatli kirdingiz.',
      admin: {
        uid: data.admin.uid,
        email: data.admin.email,
        username: data.admin.username,
        displayName: data.admin.displayName,
        role: 'admin',
        authMethod: 'google',
        passwordChangeRequired: false,
        isActive: true,
        expiresAt: data.expiresAt,
        claimsApplied: data.claimsApplied,
        claimsDiagnostic: data.claimsDiagnostic,
      },
    };
  } catch (err: any) {
    return {
      authenticated: false,
      error: `Server bilan ulanishda xatolik: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * Authenticates the single administrator via server-side scrypt username/password verification.
 * Never checks passwords in the browser and never writes tokens to localStorage.
 */
export async function loginAdminWithPassword(
  username: string,
  password: string
): Promise<AdminLoginResult> {
  try {
    const resp = await fetch('/api/admin/login-password', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(true),
      body: JSON.stringify({ username: username.trim(), password }),
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.authenticated !== true) {
      return {
        authenticated: false,
        passwordSetupRequired: Boolean(data?.passwordSetupRequired),
        error: data?.error || `Kirish rad etildi (HTTP ${resp.status}).`,
      };
    }

    setCsrfToken(data.csrfToken);
    const mustRotate = Boolean(data.passwordChangeRequired);
    return {
      authenticated: true,
      passwordChangeRequired: mustRotate,
      message: data.message || 'Tizimga muvaffaqiyatli kirdingiz.',
      admin: {
        uid: data.admin.uid,
        email: data.admin.email,
        username: data.admin.username,
        displayName: data.admin.displayName,
        role: 'admin',
        authMethod: 'password',
        passwordChangeRequired: mustRotate,
        isActive: true,
        expiresAt: data.expiresAt,
      },
    };
  } catch (err: any) {
    return {
      authenticated: false,
      error: `Server bilan ulanishda xatolik: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * One-time initial username/password admin setup (locked permanently after first claim).
 */
export async function bootstrapAdminPassword(
  username: string,
  password: string,
  requireGoogleOwnerProof = false
): Promise<AdminLoginResult> {
  let idToken: string | undefined;
  if (requireGoogleOwnerProof) {
    const googleAuth = await acquireVerifiedGoogleIdToken();
    if (!googleAuth.ok || !googleAuth.idToken) {
      return { authenticated: false, error: googleAuth.error };
    }
    idToken = googleAuth.idToken;
  }

  try {
    const resp = await fetch('/api/admin/bootstrap-password', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(true),
      body: JSON.stringify({ username: username.trim(), password, idToken }),
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.authenticated !== true) {
      return {
        authenticated: false,
        error: data?.error || `Parol hisobini sozlash rad etildi (HTTP ${resp.status}).`,
      };
    }

    setCsrfToken(data.csrfToken);
    return {
      authenticated: true,
      bootstrapped: true,
      passwordChangeRequired: Boolean(data.passwordChangeRequired),
      message: data.message,
      admin: {
        uid: data.admin.uid,
        email: data.admin.email,
        username: data.admin.username,
        displayName: data.admin.displayName,
        role: 'admin',
        authMethod: 'password',
        passwordChangeRequired: Boolean(data.passwordChangeRequired),
        isActive: true,
        expiresAt: data.expiresAt,
      },
    };
  } catch (err: any) {
    return {
      authenticated: false,
      error: `Server bilan ulanishda xatolik: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * Mandatory first-login password rotation or voluntary strong password update.
 * Rotates session cookie and revokes all older sessions across restarts.
 */
export async function changeAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<AdminLoginResult> {
  try {
    const resp = await fetch('/api/admin/change-password', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(true),
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.success !== true) {
      return {
        authenticated: false,
        error: data?.error || `Parolni almashtirish rad etildi (HTTP ${resp.status}).`,
      };
    }

    setCsrfToken(data.csrfToken);
    return {
      authenticated: true,
      passwordChangeRequired: false,
      message: data.message || 'Parol muvaffaqiyatli yangilandi.',
      admin: {
        uid: data.admin.uid,
        email: data.admin.email,
        username: data.admin.username,
        displayName: data.admin.displayName,
        role: 'admin',
        authMethod: 'password',
        passwordChangeRequired: false,
        isActive: true,
        expiresAt: data.expiresAt,
      },
    };
  } catch (err: any) {
    return {
      authenticated: false,
      error: `Server bilan ulanishda xatolik: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * Recovers admin password using verified permanent Google Owner identity.
 */
export async function recoverAdminPasswordWithGoogle(
  newPassword: string,
  username?: string
): Promise<{ success: boolean; username?: string; message?: string; error?: string }> {
  const googleAuth = await acquireVerifiedGoogleIdToken();
  if (!googleAuth.ok || !googleAuth.idToken) {
    return { success: false, error: googleAuth.error };
  }

  try {
    const resp = await fetch('/api/admin/recover-password', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(true),
      body: JSON.stringify({
        idToken: googleAuth.idToken,
        newPassword,
        username: username?.trim() || undefined,
      }),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.success !== true) {
      return {
        success: false,
        error: data?.error || `Parolni tiklash rad etildi (HTTP ${resp.status}).`,
      };
    }
    return {
      success: true,
      username: data.username,
      message: data.message,
    };
  } catch (err: any) {
    return {
      success: false,
      error: `Server bilan aloqa xatoligi: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * Validates the current HttpOnly admin session cookie with the backend server.
 */
export async function verifyPermanentAdminSession(): Promise<AdminSessionCheckResult> {
  try {
    const resp = await fetch('/api/admin/session', {
      method: 'GET',
      credentials: 'include',
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || data.authenticated !== true) {
      setCsrfToken(null);
      const isExpired = data?.reason === 'expired';
      return {
        authenticated: false,
        expired: isExpired,
        error: isExpired ? data?.error : undefined,
      };
    }

    setCsrfToken(data.csrfToken);
    return {
      authenticated: true,
      admin: {
        uid: data.admin.uid,
        email: data.admin.email,
        username: data.admin.username,
        displayName: data.admin.displayName,
        role: 'admin',
        authMethod: data.authMethod === 'password' ? 'password' : 'google',
        passwordChangeRequired: Boolean(data.passwordChangeRequired),
        isActive: true,
        expiresAt: data.expiresAt,
      },
    };
  } catch (err: any) {
    return {
      authenticated: false,
      error: `Server bilan aloqa uzildi: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}

/**
 * Logs out the administrator, persistently revokes the session on the server,
 * and signs out of Firebase Client Auth.
 */
export async function logoutPermanentAdmin(): Promise<void> {
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(false),
    });
  } catch {
    // Ignore transient network error
  } finally {
    setCsrfToken(null);
    if (auth?.currentUser) {
      await signOut(auth).catch(() => {});
    }
  }
}

/**
 * Revokes ALL active admin sessions globally across all Cloud Run instances.
 */
export async function revokeAllAdminSessions(): Promise<{ success: boolean; message: string }> {
  try {
    const resp = await fetch('/api/admin/sessions/revoke-all', {
      method: 'POST',
      credentials: 'include',
      headers: buildCsrfHeaders(false),
    });
    const data = await resp.json().catch(() => null);
    setCsrfToken(null);
    if (auth?.currentUser) {
      await signOut(auth).catch(() => {});
    }
    if (!resp.ok) {
      return {
        success: false,
        message: data?.error || 'Sessiyalarni bekor qilishda xatolik yuz berdi.',
      };
    }
    return {
      success: true,
      message: data?.message || 'Barcha faol admin sessiyalari bekor qilindi.',
    };
  } catch (err: any) {
    return {
      success: false,
      message: `Tarmoq xatosi: ${err?.message || "Noma'lum xato"}`,
    };
  }
}

/**
 * Fetches server-side ADC, IAM, Firestore, Auth, and Storage diagnostics (admin-only).
 */
export async function fetchAdminDiagnostics(
  forceRefresh = false
): Promise<{ ok: boolean; data?: AdminServerDiagnostics; error?: string }> {
  try {
    const resp = await fetch(
      forceRefresh ? '/api/admin/diagnostics/refresh' : '/api/admin/diagnostics',
      {
        method: forceRefresh ? 'POST' : 'GET',
        credentials: 'include',
        headers: forceRefresh ? buildCsrfHeaders(false) : undefined,
      }
    );
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data) {
      return {
        ok: false,
        error: data?.error || `Diagnostika olinmadi (HTTP ${resp.status}).`,
      };
    }
    return { ok: true, data: data as AdminServerDiagnostics };
  } catch (err: any) {
    return {
      ok: false,
      error: `Diagnostika so'rovi xatosi: ${err?.message || 'Tarmoq xatosi'}`,
    };
  }
}
