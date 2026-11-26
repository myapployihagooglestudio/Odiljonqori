/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Zero-Manual-Secrets Firebase Client Runtime
 *
 * Hydrates public Firebase Web App config automatically from `/api/firebase-config`
 * (Cloud Run ADC Firebase Management API discovery, `firebase-applet-config.json`, or runtime env)
 * or build-time `VITE_FIREBASE_*` public identifiers.
 * Never stores credentials or admin session tokens in localStorage.
 */

import {
  initializeApp,
  getApps,
  getApp,
  deleteApp,
  type FirebaseApp,
} from 'firebase/app';
import {
  getFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getAuth, type Auth, type User } from 'firebase/auth';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

export interface FirebaseRuntimeConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

export type FirebaseConfigSource =
  | 'adc-discovery'
  | 'applet-config'
  | 'environment'
  | 'none';

export const FIREBASE_ENV_KEYS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
} as const;

export interface FirebaseConfigValidation {
  isComplete: boolean;
  isValidFormat: boolean;
  source: FirebaseConfigSource;
  config: FirebaseRuntimeConfig | null;
  missingKeys: string[];
  invalidKeys: string[];
  error?: string;
}

export interface FirebaseDiscoveryInfo {
  attempted: boolean;
  succeeded: boolean;
  message: string;
}

// Legacy localStorage keys removed in Phase 01-H — purged safely on startup
const LEGACY_STORAGE_KEYS = [
  'odiljon_qori_firebase_config',
  'odiljon_qori_admin_session_v2',
];

let serverRuntimeConfig: Partial<FirebaseRuntimeConfig> | null = null;
let serverRuntimeSource: FirebaseConfigSource = 'none';
let serverDiscoveryInfo: FirebaseDiscoveryInfo = {
  attempted: false,
  succeeded: false,
  message: 'Server konfiguratsiyasi kutilmoqda...',
};

export function isPlaceholderValue(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return true;
  const v = val.trim();
  if (!v) return true;
  const lower = v.toLowerCase();
  if (
    lower.includes('your-project-id') ||
    lower.includes('remixed-project-id') ||
    lower.includes('remixed-firestore-database-id') ||
    lower.includes('aizasyxxxxxx') ||
    lower.startsWith('my_') ||
    lower.includes('placeholder') ||
    lower.includes('example') ||
    v === '123456789012' ||
    v === '123456789' ||
    lower.includes('abcdef123456') ||
    v.startsWith('<')
  ) {
    return true;
  }
  return false;
}

function cleanValue(val?: string | null): string {
  if (!val || isPlaceholderValue(val)) return '';
  return val.trim();
}

export function getEnvFirebaseConfig(): Partial<FirebaseRuntimeConfig> {
  const apiKey =
    cleanValue(serverRuntimeConfig?.apiKey) ||
    cleanValue(import.meta.env.VITE_FIREBASE_API_KEY);
  const authDomain =
    cleanValue(serverRuntimeConfig?.authDomain) ||
    cleanValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
  const projectId =
    cleanValue(serverRuntimeConfig?.projectId) ||
    cleanValue(import.meta.env.VITE_FIREBASE_PROJECT_ID);
  const storageBucket =
    cleanValue(serverRuntimeConfig?.storageBucket) ||
    cleanValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
  const messagingSenderId =
    cleanValue(serverRuntimeConfig?.messagingSenderId) ||
    cleanValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const appId =
    cleanValue(serverRuntimeConfig?.appId) ||
    cleanValue(import.meta.env.VITE_FIREBASE_APP_ID);
  const firestoreDatabaseId = cleanValue(serverRuntimeConfig?.firestoreDatabaseId);

  const cfg: Partial<FirebaseRuntimeConfig> = {};
  if (apiKey) cfg.apiKey = apiKey;
  if (authDomain) cfg.authDomain = authDomain;
  if (projectId) cfg.projectId = projectId;
  if (storageBucket) cfg.storageBucket = storageBucket;
  if (messagingSenderId) cfg.messagingSenderId = messagingSenderId;
  if (appId) cfg.appId = appId;
  if (firestoreDatabaseId) cfg.firestoreDatabaseId = firestoreDatabaseId;

  return cfg;
}

export function checkMissingKeys(
  cfg: Partial<FirebaseRuntimeConfig> | null | undefined
): string[] {
  if (!cfg) return Object.values(FIREBASE_ENV_KEYS);
  const missing: string[] = [];
  if (!cleanValue(cfg.apiKey)) missing.push(FIREBASE_ENV_KEYS.apiKey);
  if (!cleanValue(cfg.authDomain)) missing.push(FIREBASE_ENV_KEYS.authDomain);
  if (!cleanValue(cfg.projectId)) missing.push(FIREBASE_ENV_KEYS.projectId);
  if (!cleanValue(cfg.storageBucket)) missing.push(FIREBASE_ENV_KEYS.storageBucket);
  if (!cleanValue(cfg.messagingSenderId)) missing.push(FIREBASE_ENV_KEYS.messagingSenderId);
  if (!cleanValue(cfg.appId)) missing.push(FIREBASE_ENV_KEYS.appId);
  return missing;
}

export function checkInvalidFormatKeys(
  cfg: Partial<FirebaseRuntimeConfig> | null | undefined
): { invalidKeys: string[]; reason?: string } {
  if (!cfg) return { invalidKeys: [] };
  const invalidKeys: string[] = [];
  const reasons: string[] = [];

  if (cfg.apiKey && (!cfg.apiKey.startsWith('AIza') || cfg.apiKey.length < 25)) {
    invalidKeys.push(FIREBASE_ENV_KEYS.apiKey);
    reasons.push("VITE_FIREBASE_API_KEY noto'g'ri formatda");
  }
  if (cfg.projectId && !/^[a-z0-9-]+$/i.test(cfg.projectId)) {
    invalidKeys.push(FIREBASE_ENV_KEYS.projectId);
    reasons.push("VITE_FIREBASE_PROJECT_ID noto'g'ri formatda");
  }
  if (cfg.authDomain && !cfg.authDomain.includes('.')) {
    invalidKeys.push(FIREBASE_ENV_KEYS.authDomain);
    reasons.push("VITE_FIREBASE_AUTH_DOMAIN noto'g'ri formatda");
  }
  if (cfg.storageBucket && !cfg.storageBucket.includes('.')) {
    invalidKeys.push(FIREBASE_ENV_KEYS.storageBucket);
    reasons.push("VITE_FIREBASE_STORAGE_BUCKET noto'g'ri formatda");
  }
  if (cfg.messagingSenderId && !/^\d+$/.test(cfg.messagingSenderId)) {
    invalidKeys.push(FIREBASE_ENV_KEYS.messagingSenderId);
    reasons.push("VITE_FIREBASE_MESSAGING_SENDER_ID faqat raqamlardan iborat bo'lishi kerak");
  }
  if (cfg.appId && !cfg.appId.includes(':')) {
    invalidKeys.push(FIREBASE_ENV_KEYS.appId);
    reasons.push("VITE_FIREBASE_APP_ID haqiqiy Firebase App ID formatida bo'lishi kerak");
  }

  return {
    invalidKeys,
    reason: reasons.length > 0 ? reasons.join('; ') : undefined,
  };
}

export function getFirebaseConfigValidation(): FirebaseConfigValidation {
  const cfg = getEnvFirebaseConfig();
  const missingKeys = checkMissingKeys(cfg);
  const hasAny = Object.keys(cfg).length > 0;
  const resolvedSource: FirebaseConfigSource =
    serverRuntimeSource !== 'none'
      ? serverRuntimeSource
      : hasAny
      ? 'environment'
      : 'none';

  if (missingKeys.length > 0) {
    return {
      isComplete: false,
      isValidFormat: false,
      source: resolvedSource,
      config: null,
      missingKeys,
      invalidKeys: [],
      error: serverDiscoveryInfo.attempted && !serverDiscoveryInfo.succeeded
        ? serverDiscoveryInfo.message
        : `Firebase Web App konfiguratsiyasi hali aniqlanmagan. Yetishmayotgan maydonlar: ${missingKeys.join(', ')}`,
    };
  }

  const formatCheck = checkInvalidFormatKeys(cfg);
  if (formatCheck.invalidKeys.length > 0) {
    return {
      isComplete: true,
      isValidFormat: false,
      source: resolvedSource,
      config: null,
      missingKeys: [],
      invalidKeys: formatCheck.invalidKeys,
      error: `Firebase Web App parametrlari yaroqsiz: ${formatCheck.reason}`,
    };
  }

  return {
    isComplete: true,
    isValidFormat: true,
    source: resolvedSource,
    config: cfg as FirebaseRuntimeConfig,
    missingKeys: [],
    invalidKeys: [],
  };
}

export function getFirebaseDiscoveryInfo(): FirebaseDiscoveryInfo {
  return serverDiscoveryInfo;
}

// ============================================================================
// FIREBASE DYNAMIC LIFECYCLE & LIVE BINDINGS
// ============================================================================

export let isFirebaseActive = false;
export let firebaseConfigSource: FirebaseConfigSource = 'none';
export let app: FirebaseApp | null = null;
export let db: Firestore | null = null;
export let auth: Auth | null = null;
export let storage: FirebaseStorage | null = null;
export let firebaseConfigError: string | undefined = undefined;
export let firebaseMissingKeys: string[] = [];

type FirebaseLifecycleListener = () => void;
const lifecycleListeners = new Set<FirebaseLifecycleListener>();

export function onFirebaseLifecycleChange(listener: FirebaseLifecycleListener): () => void {
  lifecycleListeners.add(listener);
  return () => {
    lifecycleListeners.delete(listener);
  };
}

function notifyLifecycleListeners(): void {
  lifecycleListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function initFirebase(): {
  isConfigured: boolean;
  source: FirebaseConfigSource;
  app: FirebaseApp | null;
  db: Firestore | null;
  auth: Auth | null;
  storage: FirebaseStorage | null;
  error?: string;
  missingKeys: string[];
} {
  const validation = getFirebaseConfigValidation();

  if (!validation.isComplete || !validation.isValidFormat || !validation.config) {
    isFirebaseActive = false;
    firebaseConfigSource = validation.source;
    app = null;
    db = null;
    auth = null;
    storage = null;
    firebaseConfigError = validation.error;
    firebaseMissingKeys = validation.missingKeys;
    return {
      isConfigured: false,
      source: validation.source,
      app: null,
      db: null,
      auth: null,
      storage: null,
      error: validation.error,
      missingKeys: validation.missingKeys,
    };
  }

  const { config } = validation;

  try {
    const firebaseApp =
      getApps().length === 0
        ? initializeApp({
            apiKey: config.apiKey,
            authDomain: config.authDomain,
            projectId: config.projectId,
            storageBucket: config.storageBucket,
            messagingSenderId: config.messagingSenderId,
            appId: config.appId,
          })
        : getApp();

    const firestoreInstance =
      config.firestoreDatabaseId && config.firestoreDatabaseId !== '(default)'
        ? getFirestore(firebaseApp, config.firestoreDatabaseId)
        : getFirestore(firebaseApp);

    const authInstance = getAuth(firebaseApp);
    const bucketUrl = config.storageBucket.startsWith('gs://')
      ? config.storageBucket
      : `gs://${config.storageBucket}`;
    const storageInstance = getStorage(firebaseApp, bucketUrl);

    isFirebaseActive = true;
    firebaseConfigSource = validation.source;
    app = firebaseApp;
    db = firestoreInstance;
    auth = authInstance;
    storage = storageInstance;
    firebaseConfigError = undefined;
    firebaseMissingKeys = [];

    return {
      isConfigured: true,
      source: validation.source,
      app: firebaseApp,
      db: firestoreInstance,
      auth: authInstance,
      storage: storageInstance,
      missingKeys: [],
    };
  } catch (err: any) {
    const errMsg = `Firebase ishga tushirishda xatolik: ${err?.message || String(err)}`;
    isFirebaseActive = false;
    firebaseConfigSource = validation.source;
    app = null;
    db = null;
    auth = null;
    storage = null;
    firebaseConfigError = errMsg;
    firebaseMissingKeys = [];

    return {
      isConfigured: false,
      source: validation.source,
      app: null,
      db: null,
      auth: null,
      storage: null,
      error: errMsg,
      missingKeys: [],
    };
  }
}

export async function reinitializeFirebase(): Promise<{
  isConfigured: boolean;
  source: FirebaseConfigSource;
  app: FirebaseApp | null;
  db: Firestore | null;
  auth: Auth | null;
  storage: FirebaseStorage | null;
  error?: string;
  missingKeys: string[];
}> {
  try {
    const existingApps = getApps();
    if (existingApps.length > 0) {
      await Promise.all(existingApps.map((a) => deleteApp(a).catch(() => {})));
    }
  } catch {
    // ignore teardown notice
  }

  app = null;
  db = null;
  auth = null;
  storage = null;
  isFirebaseActive = false;

  const result = initFirebase();
  notifyLifecycleListeners();
  return result;
}

/**
 * Hydrates public Firebase Web App config from `/api/firebase-config`
 * (backed by Cloud Run ADC Firebase Management API discovery, `firebase-applet-config.json`, or runtime env).
 */
export async function syncServerFirebaseConfig(): Promise<void> {
  try {
    const resp = await fetch('/api/firebase-config', {
      method: 'GET',
      credentials: 'include',
    });
    if (!resp.ok) return;

    const data = await resp.json();
    if (data?.discoveryStatus) {
      serverDiscoveryInfo = data.discoveryStatus;
    }

    if (data?.source) {
      serverRuntimeSource = data.source as FirebaseConfigSource;
    }

    if (data?.config) {
      const hasServerValues = Object.values(data.config).some((v) => Boolean(v));
      serverRuntimeConfig = hasServerValues ? data.config : null;
    }

    await reinitializeFirebase();
  } catch {
    // Ignore transient network error during static boot
  }
}

// Purge any legacy localStorage admin tokens or manual Firebase configs
if (typeof window !== 'undefined') {
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage restriction
  }
}

// Initial boot execution
initFirebase();
if (typeof window !== 'undefined') {
  syncServerFirebaseConfig();
}

// ============================================================================
// SERVER-VERIFIED PERMANENT OWNER CHECK (HTTPONLY COOKIE — ZERO LOCALSTORAGE)
// ============================================================================

/**
 * Verifies whether the current browser session holds a valid server-side HttpOnly
 * admin session cookie AND (if Firebase Client Auth is signed in) matches the
 * verified permanent owner UID.
 */
export async function checkIsUserAdmin(user?: User | null): Promise<boolean> {
  try {
    const resp = await fetch('/api/admin/session', {
      method: 'GET',
      credentials: 'include',
    });

    if (!resp.ok) {
      return false;
    }

    const data = await resp.json().catch(() => null);
    if (
      !data ||
      data.authenticated !== true ||
      data.admin?.role !== 'admin' ||
      !data.admin?.uid
    ) {
      return false;
    }

    const activeFbUser = user ?? auth?.currentUser ?? null;
    if (activeFbUser && activeFbUser.uid !== data.admin.uid) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}
