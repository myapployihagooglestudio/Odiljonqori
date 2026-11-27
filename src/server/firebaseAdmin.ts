/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Zero-Manual-Secrets Firebase Admin SDK (ADC) & Web App Discovery
 *
 * Uses Google Cloud Application Default Credentials (`applicationDefault()`) natively.
 * Requires ZERO manual Service Account JSON keys, client emails, or private keys.
 * Discovers registered Firebase Web App public client config via Firebase Management API when permitted.
 */

import fs from 'fs';
import path from 'path';
import {
  applicationDefault,
  getApp,
  getApps,
  initializeApp,
  type App,
} from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export interface FirebasePublicClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

export type FirebaseConfigDiscoverySource =
  | 'adc-discovery'
  | 'applet-config'
  | 'environment'
  | 'none';

export interface FirebaseClientConfigResult {
  config: FirebasePublicClientConfig;
  source: FirebaseConfigDiscoverySource;
  missingKeys: string[];
  invalidKeys: string[];
  isComplete: boolean;
  discoveryStatus: {
    attempted: boolean;
    succeeded: boolean;
    message: string;
    requiredApi?: string;
    requiredRole?: string;
  };
}

export interface IamPermissionDiagnostic {
  capability: string;
  role: string;
  status: 'ok' | 'missing_permission' | 'unconfigured' | 'error';
  detail: string;
}

export interface ServerFirebaseDiagnostics {
  checkedAt: string;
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
    configSource: FirebaseConfigDiscoverySource;
    webAppConfigured: boolean;
    webAppDiscoveryMessage: string;
  };
  services: {
    firebaseAdminSdk: { ok: boolean; detail: string };
    firebaseAuth: { ok: boolean; detail: string };
    firestore: { ok: boolean; detail: string };
    firestoreRead: { ok: boolean; latencyMs?: number; detail: string };
    firestoreWrite: { ok: boolean; verifiedReadBack?: boolean; cleanedUp?: boolean; latencyMs?: number; detail: string };
    storage: { ok: boolean; detail: string };
  };
  iamPermissions: IamPermissionDiagnostic[];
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

export interface VerifiedGoogleIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  picture?: string;
  signInProvider: string;
}

const VALID_PROJECT_ID_RE = /^[a-z][a-z0-9-]{4,30}$/;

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

function cleanVal(val?: string | null): string {
  if (!val || isPlaceholderValue(val)) return '';
  return val.trim();
}

export function validatePublicFirebaseConfig(cfg: Partial<FirebasePublicClientConfig>): {
  config: FirebasePublicClientConfig;
  missingKeys: string[];
  invalidKeys: string[];
  isComplete: boolean;
} {
  const normalized: FirebasePublicClientConfig = {
    apiKey: cleanVal(cfg.apiKey),
    authDomain: cleanVal(cfg.authDomain),
    projectId: cleanVal(cfg.projectId),
    storageBucket: cleanVal(cfg.storageBucket),
    messagingSenderId: cleanVal(cfg.messagingSenderId),
    appId: cleanVal(cfg.appId),
    ...(cleanVal(cfg.firestoreDatabaseId)
      ? { firestoreDatabaseId: cleanVal(cfg.firestoreDatabaseId) }
      : {}),
  };

  const missingKeys: string[] = [];
  if (!normalized.apiKey) missingKeys.push('VITE_FIREBASE_API_KEY');
  if (!normalized.authDomain) missingKeys.push('VITE_FIREBASE_AUTH_DOMAIN');
  if (!normalized.projectId) missingKeys.push('VITE_FIREBASE_PROJECT_ID');
  if (!normalized.storageBucket) missingKeys.push('VITE_FIREBASE_STORAGE_BUCKET');
  if (!normalized.messagingSenderId) missingKeys.push('VITE_FIREBASE_MESSAGING_SENDER_ID');
  if (!normalized.appId) missingKeys.push('VITE_FIREBASE_APP_ID');

  const invalidKeys: string[] = [];
  if (normalized.apiKey && (!normalized.apiKey.startsWith('AIza') || normalized.apiKey.length < 25)) {
    invalidKeys.push('VITE_FIREBASE_API_KEY');
  }
  if (normalized.projectId && !/^[a-z0-9-]+$/i.test(normalized.projectId)) {
    invalidKeys.push('VITE_FIREBASE_PROJECT_ID');
  }
  if (normalized.authDomain && !normalized.authDomain.includes('.')) {
    invalidKeys.push('VITE_FIREBASE_AUTH_DOMAIN');
  }
  if (normalized.storageBucket && !normalized.storageBucket.includes('.')) {
    invalidKeys.push('VITE_FIREBASE_STORAGE_BUCKET');
  }
  if (normalized.messagingSenderId && !/^\d+$/.test(normalized.messagingSenderId)) {
    invalidKeys.push('VITE_FIREBASE_MESSAGING_SENDER_ID');
  }
  if (normalized.appId && !normalized.appId.includes(':')) {
    invalidKeys.push('VITE_FIREBASE_APP_ID');
  }

  return {
    config: normalized,
    missingKeys,
    invalidKeys,
    isComplete: missingKeys.length === 0 && invalidKeys.length === 0,
  };
}

/**
 * Reads optional `firebase-applet-config.json` from workspace root if provisioned.
 * Rejects remix placeholders safely.
 */
export function readAppletConfigFile(rootDir = process.cwd()): Partial<FirebasePublicClientConfig> | null {
  try {
    const filePath = path.resolve(rootDir, 'firebase-applet-config.json');
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const cfg: Partial<FirebasePublicClientConfig> = {
      apiKey: cleanVal(parsed.apiKey),
      authDomain: cleanVal(parsed.authDomain),
      projectId: cleanVal(parsed.projectId),
      storageBucket: cleanVal(parsed.storageBucket),
      messagingSenderId: cleanVal(parsed.messagingSenderId),
      appId: cleanVal(parsed.appId),
      firestoreDatabaseId: cleanVal(parsed.firestoreDatabaseId),
    };
    const hasAny = Object.values(cfg).some(Boolean);
    return hasAny ? cfg : null;
  } catch {
    return null;
  }
}

/**
 * Reads public Firebase Web App config from standard runtime environment variables.
 */
export function readEnvPublicFirebaseConfig(
  env: NodeJS.ProcessEnv = process.env
): Partial<FirebasePublicClientConfig> {
  const pick = (viteKey: string, plainKey: string): string =>
    cleanVal(env[viteKey]) || cleanVal(env[plainKey]);

  return {
    apiKey: pick('VITE_FIREBASE_API_KEY', 'FIREBASE_API_KEY'),
    authDomain: pick('VITE_FIREBASE_AUTH_DOMAIN', 'FIREBASE_AUTH_DOMAIN'),
    projectId: pick('VITE_FIREBASE_PROJECT_ID', 'FIREBASE_PROJECT_ID'),
    storageBucket: pick('VITE_FIREBASE_STORAGE_BUCKET', 'FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: pick('VITE_FIREBASE_MESSAGING_SENDER_ID', 'FIREBASE_MESSAGING_SENDER_ID'),
    appId: pick('VITE_FIREBASE_APP_ID', 'FIREBASE_APP_ID'),
    firestoreDatabaseId: pick('VITE_FIREBASE_DATABASE_ID', 'FIREBASE_DATABASE_ID'),
  };
}

/**
 * Discovers the target Google Cloud / Firebase Project ID from supported runtime
 * environment variables or `firebase-applet-config.json`.
 * Never invents a project ID or switches to an unrelated project.
 */
export function discoverProjectId(
  env: NodeJS.ProcessEnv = process.env,
  rootDir = process.cwd()
): { projectId: string | null; source: string; firestoreDatabaseId: string } {
  const appletCfg = readAppletConfigFile(rootDir);
  const envDbId =
    cleanVal(env.VITE_FIREBASE_DATABASE_ID) ||
    cleanVal(env.FIREBASE_DATABASE_ID) ||
    cleanVal(appletCfg?.firestoreDatabaseId) ||
    '(default)';

  const candidates: Array<[string, string | undefined]> = [
    ['VITE_FIREBASE_PROJECT_ID', env.VITE_FIREBASE_PROJECT_ID],
    ['FIREBASE_PROJECT_ID', env.FIREBASE_PROJECT_ID],
    ['firebase-applet-config.json', appletCfg?.projectId],
    ['GOOGLE_CLOUD_PROJECT', env.GOOGLE_CLOUD_PROJECT],
    ['GCLOUD_PROJECT', env.GCLOUD_PROJECT],
    ['GCP_PROJECT', env.GCP_PROJECT],
  ];

  for (const [source, rawVal] of candidates) {
    const cleaned = cleanVal(rawVal);
    if (cleaned && VALID_PROJECT_ID_RE.test(cleaned)) {
      return { projectId: cleaned, source, firestoreDatabaseId: envDbId };
    }
  }

  return { projectId: null, source: 'none', firestoreDatabaseId: envDbId };
}

export interface FirebaseAdminServiceDeps {
  env?: NodeJS.ProcessEnv;
  rootDir?: string;
  fetchImpl?: typeof fetch;
  getAdcAccessToken?: () => Promise<string | null>;
}

const DISCOVERY_CACHE_TTL_MS = 5 * 60 * 1000;

export class FirebaseAdminRuntime {
  private readonly env: NodeJS.ProcessEnv;
  private readonly rootDir: string;
  private readonly fetchImpl: typeof fetch;
  private readonly customGetAdcToken?: () => Promise<string | null>;

  private cachedConfig: { value: FirebaseClientConfigResult; expiresAt: number } | null = null;
  private adminApp: App | null = null;
  private initError: string | null = null;
  private lastSuccessfulCheckAt: string | null = null;

  constructor(deps: FirebaseAdminServiceDeps = {}) {
    this.env = deps.env ?? process.env;
    this.rootDir = deps.rootDir ?? process.cwd();
    this.fetchImpl = deps.fetchImpl ?? fetch;
    this.customGetAdcToken = deps.getAdcAccessToken;
  }

  isCloudRun(): boolean {
    return Boolean(this.env.K_SERVICE && this.env.K_SERVICE.trim());
  }

  getProjectDiscovery() {
    return discoverProjectId(this.env, this.rootDir);
  }

  /**
   * Acquires an OAuth2 access token using Application Default Credentials (Cloud Run attached SA or local ADC).
   * Token is used exclusively server-side for Firebase Management API calls and never logged or returned to clients.
   */
  async acquireAdcAccessToken(): Promise<{ ok: boolean; token: string | null; detail: string }> {
    try {
      if (this.customGetAdcToken) {
        const token = await this.customGetAdcToken();
        return token
          ? { ok: true, token, detail: 'ADC access token olindi.' }
          : { ok: false, token: null, detail: 'ADC token mavjud emas.' };
      }

      const cred = applicationDefault();
      const accessTokenObj = await cred.getAccessToken();
      if (accessTokenObj?.access_token) {
        return {
          ok: true,
          token: accessTokenObj.access_token,
          detail: this.isCloudRun()
            ? 'Cloud Run biriktirilgan Service Account (ADC) faol.'
            : 'Lokal Google Cloud ADC (gcloud auth application-default) faol.',
        };
      }
      return {
        ok: false,
        token: null,
        detail: 'ADC token qaytarilmadi.',
      };
    } catch (err: any) {
      return {
        ok: false,
        token: null,
        detail: this.isCloudRun()
          ? `Cloud Run ADC xatoligi: ${sanitizeErrorMessage(err)}`
          : `Lokal muhitda ADC topilmadi (ishlab chiqish uchun xavfsiz fallback faol): ${sanitizeErrorMessage(err)}`,
      };
    }
  }

  /**
   * Initializes Firebase Admin SDK strictly via Application Default Credentials (`applicationDefault()`).
   * Zero manual Service Account JSON keys, client emails, or private keys.
   */
  ensureAdminApp(explicitProjectId?: string): { ok: boolean; app: App | null; detail: string } {
    const projectInfo = this.getProjectDiscovery();
    const targetProjectId = cleanVal(explicitProjectId) || projectInfo.projectId;

    if (this.adminApp) {
      return {
        ok: true,
        app: this.adminApp,
        detail: targetProjectId
          ? `Firebase Admin SDK (ADC) faol — loyiha: ${targetProjectId}`
          : 'Firebase Admin SDK (ADC) faol.',
      };
    }

    try {
      if (getApps().length > 0) {
        this.adminApp = getApp();
        this.initError = null;
        return {
          ok: true,
          app: this.adminApp,
          detail: `Firebase Admin SDK mavjud instansiyaga ulandi (${targetProjectId || 'ADC'}).`,
        };
      }

      const appOptions: { credential: ReturnType<typeof applicationDefault>; projectId?: string } = {
        credential: applicationDefault(),
      };
      if (targetProjectId) {
        appOptions.projectId = targetProjectId;
      }

      this.adminApp = initializeApp(appOptions);
      this.initError = null;
      return {
        ok: true,
        app: this.adminApp,
        detail: targetProjectId
          ? `Firebase Admin SDK Application Default Credentials (ADC) orqali ishga tushdi (loyiha: ${targetProjectId}).`
          : 'Firebase Admin SDK Application Default Credentials (ADC) orqali ishga tushdi (projectId kutilmoqda).',
      };
    } catch (err: any) {
      this.initError = sanitizeErrorMessage(err);
      return {
        ok: false,
        app: null,
        detail: `Firebase Admin SDK (ADC) ishga tushmadi: ${this.initError}`,
      };
    }
  }

  getAdminFirestore(): Firestore | null {
    const init = this.ensureAdminApp();
    if (!init.ok || !init.app) return null;
    const { firestoreDatabaseId } = this.getProjectDiscovery();
    if (firestoreDatabaseId && firestoreDatabaseId !== '(default)') {
      return getFirestore(init.app, firestoreDatabaseId);
    }
    return getFirestore(init.app);
  }

  /**
   * Discovers the registered Firebase Web App's non-secret client configuration
   * via Firebase Management API using Cloud Run ADC.
   * Does NOT create projects, switch projects, or fabricate App IDs.
   */
  async discoverWebAppConfigViaAdc(projectId: string): Promise<{
    config: Partial<FirebasePublicClientConfig> | null;
    status: FirebaseClientConfigResult['discoveryStatus'];
  }> {
    if (!VALID_PROJECT_ID_RE.test(projectId)) {
      return {
        config: null,
        status: {
          attempted: false,
          succeeded: false,
          message: "Yaroqli Firebase Project ID aniqlanmadi (GOOGLE_CLOUD_PROJECT yoki VITE_FIREBASE_PROJECT_ID sozlanmagan).",
        },
      };
    }

    const adc = await this.acquireAdcAccessToken();
    if (!adc.ok || !adc.token) {
      return {
        config: null,
        status: {
          attempted: true,
          succeeded: false,
          message: adc.detail,
        },
      };
    }

    const encodedProject = encodeURIComponent(projectId);
    const listUrl = `https://firebase.googleapis.com/v1beta1/projects/${encodedProject}/webApps`;

    try {
      const listResp = await this.fetchImpl(listUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${adc.token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (listResp.status === 403 || listResp.status === 401) {
        const bodyText = await listResp.text().catch(() => '');
        const isApiDisabled =
          bodyText.includes('has not been used in project') ||
          bodyText.includes('SERVICE_DISABLED');

        return {
          config: null,
          status: {
            attempted: true,
            succeeded: false,
            requiredApi: isApiDisabled ? 'firebase.googleapis.com' : undefined,
            requiredRole: 'roles/firebase.viewer',
            message: isApiDisabled
              ? "Firebase Management API (firebase.googleapis.com) ushbu Google Cloud loyihasida yoqilmagan."
              : "Cloud Run Service Account'da Firebase Web App ro'yxatini o'qish uchun 'roles/firebase.viewer' ruxsati yetishmayapti.",
          },
        };
      }

      if (listResp.status === 404) {
        return {
          config: null,
          status: {
            attempted: true,
            succeeded: false,
            message: `Loyiha (${projectId}) Firebase bilan ulanmagan yoki mavjud emas.`,
          },
        };
      }

      if (!listResp.ok) {
        return {
          config: null,
          status: {
            attempted: true,
            succeeded: false,
            message: `Firebase Management API kutilmagan javob qaytardi (HTTP ${listResp.status}).`,
          },
        };
      }

      const listData = (await listResp.json()) as {
        apps?: Array<{ appId?: string; name?: string; displayName?: string }>;
      };
      const webApps = Array.isArray(listData.apps) ? listData.apps : [];

      if (webApps.length === 0) {
        return {
          config: null,
          status: {
            attempted: true,
            succeeded: false,
            message: `Firebase loyihasida (${projectId}) ro'yxatdan o'tgan Web App topilmadi. Firebase Console orqali Web App qo'shing (ilova soxta App ID yaratmaydi).`,
          },
        };
      }

      const preferredApp =
        webApps.find((a) => (a.displayName || '').toLowerCase().includes('odiljon')) ||
        webApps[0];

      if (!preferredApp.appId) {
        return {
          config: null,
          status: {
            attempted: true,
            succeeded: false,
            message: 'Ro‘yxatdan o‘tgan Web App uchun appId topilmadi.',
          },
        };
      }

      const configUrl = `https://firebase.googleapis.com/v1beta1/projects/${encodedProject}/webApps/${encodeURIComponent(
        preferredApp.appId
      )}/config`;

      const cfgResp = await this.fetchImpl(configUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${adc.token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!cfgResp.ok) {
        return {
          config: null,
          status: {
            attempted: true,
            succeeded: false,
            requiredRole: cfgResp.status === 403 ? 'roles/firebase.viewer' : undefined,
            message: `Firebase Web App konfiguratsiyasini olishda xatolik (HTTP ${cfgResp.status}).`,
          },
        };
      }

      const cfgData = (await cfgResp.json()) as Record<string, string | undefined>;
      const discovered: Partial<FirebasePublicClientConfig> = {
        apiKey: cleanVal(cfgData.apiKey),
        authDomain: cleanVal(cfgData.authDomain),
        projectId: cleanVal(cfgData.projectId) || projectId,
        storageBucket: cleanVal(cfgData.storageBucket),
        messagingSenderId: cleanVal(cfgData.messagingSenderId),
        appId: cleanVal(cfgData.appId) || preferredApp.appId,
      };

      const validation = validatePublicFirebaseConfig(discovered);
      if (!validation.isComplete) {
        return {
          config: discovered,
          status: {
            attempted: true,
            succeeded: false,
            message: `Aniqlangan Firebase Web App konfiguratsiyasi to'liq emas: ${validation.missingKeys.join(', ')}`,
          },
        };
      }

      return {
        config: validation.config,
        status: {
          attempted: true,
          succeeded: true,
          message: `Firebase Web App konfiguratsiyasi Cloud Run ADC orqali avtomatik aniqlandi (loyiha: ${validation.config.projectId}).`,
        },
      };
    } catch (err: any) {
      return {
        config: null,
        status: {
          attempted: true,
          succeeded: false,
          message: `Firebase Management API so'rovida xatolik: ${sanitizeErrorMessage(err)}`,
        },
      };
    }
  }

  /**
   * Resolves the non-secret public Firebase Web App config using strict priority:
   * 1. `firebase-applet-config.json` (if provisioned by Firebase integration)
   * 2. Runtime public environment variables (`VITE_FIREBASE_*` / `FIREBASE_*`)
   * 3. Automatic discovery via Firebase Management API using Cloud Run ADC
   * Caches ONLY non-secret public configuration in memory for 5 minutes.
   */
  async resolvePublicClientConfig(forceRefresh = false): Promise<FirebaseClientConfigResult> {
    const now = Date.now();
    if (!forceRefresh && this.cachedConfig && now < this.cachedConfig.expiresAt) {
      return this.cachedConfig.value;
    }

    const projectDiscovery = this.getProjectDiscovery();
    const appletCfg = readAppletConfigFile(this.rootDir);
    if (appletCfg) {
      const validated = validatePublicFirebaseConfig(appletCfg);
      if (validated.isComplete) {
        const result: FirebaseClientConfigResult = {
          ...validated,
          source: 'applet-config',
          discoveryStatus: {
            attempted: false,
            succeeded: true,
            message: "Konfiguratsiya 'firebase-applet-config.json' faylidan yuklandi.",
          },
        };
        this.cachedConfig = { value: result, expiresAt: now + DISCOVERY_CACHE_TTL_MS };
        return result;
      }
    }

    const envCfg = readEnvPublicFirebaseConfig(this.env);
    const envValidated = validatePublicFirebaseConfig(envCfg);
    if (envValidated.isComplete) {
      const result: FirebaseClientConfigResult = {
        ...envValidated,
        source: 'environment',
        discoveryStatus: {
          attempted: false,
          succeeded: true,
          message: 'Ommaviy Firebase Web App konfiguratsiyasi runtime muhitidan yuklandi.',
        },
      };
      this.cachedConfig = { value: result, expiresAt: now + DISCOVERY_CACHE_TTL_MS };
      return result;
    }

    // Attempt zero-manual-secrets discovery via Firebase Management API using Cloud Run ADC
    let discoveryStatus: FirebaseClientConfigResult['discoveryStatus'] = {
      attempted: false,
      succeeded: false,
      message:
        'Firebase Project ID aniqlanmadi. Cloud Run loyihasida GOOGLE_CLOUD_PROJECT yoki VITE_FIREBASE_PROJECT_ID o‘rnatilishi kerak.',
    };

    if (projectDiscovery.projectId) {
      const discovered = await this.discoverWebAppConfigViaAdc(projectDiscovery.projectId);
      discoveryStatus = discovered.status;
      if (discovered.config) {
        const merged: Partial<FirebasePublicClientConfig> = {
          ...envCfg,
          ...discovered.config,
          firestoreDatabaseId:
            projectDiscovery.firestoreDatabaseId !== '(default)'
              ? projectDiscovery.firestoreDatabaseId
              : undefined,
        };
        const validated = validatePublicFirebaseConfig(merged);
        if (validated.isComplete) {
          const result: FirebaseClientConfigResult = {
            ...validated,
            source: 'adc-discovery',
            discoveryStatus,
          };
          this.cachedConfig = { value: result, expiresAt: now + DISCOVERY_CACHE_TTL_MS };
          return result;
        }
      }
    }

    const fallbackResult: FirebaseClientConfigResult = {
      ...envValidated,
      source: Object.values(envCfg).some(Boolean) ? 'environment' : 'none',
      discoveryStatus,
    };

    // Cache failures briefly (30s) to avoid hammering Management API while staying responsive
    this.cachedConfig = { value: fallbackResult, expiresAt: now + 30_000 };
    return fallbackResult;
  }

  /**
   * Verifies a Firebase ID token issued by Firebase Authentication (Google Sign-In).
   * Note: `verifyIdToken(idToken, false)` uses Google's public JWKS certificates and requires
   * ZERO IAM permissions; revocation check (`true`) requires `roles/firebaseauth.viewer`.
   */
  async verifyGoogleFirebaseIdToken(idToken: string): Promise<{
    ok: boolean;
    identity?: VerifiedGoogleIdentity;
    error?: string;
    code?: string;
  }> {
    if (!idToken || typeof idToken !== 'string' || idToken.length < 20) {
      return { ok: false, error: 'Yaroqsiz Firebase ID tokeni.', code: 'invalid_token' };
    }

    const clientCfg = await this.resolvePublicClientConfig();
    const projectId = clientCfg.config.projectId || this.getProjectDiscovery().projectId;

    if (!projectId) {
      return {
        ok: false,
        error: 'Firebase loyihasi (Project ID) aniqlanmaganligi sababli ID tokenni tekshirib bo‘lmadi.',
        code: 'project_unconfigured',
      };
    }

    const init = this.ensureAdminApp(projectId);
    if (!init.ok || !init.app) {
      return {
        ok: false,
        error: init.detail,
        code: 'admin_init_failed',
      };
    }

    try {
      const adminAuth = getAuth(init.app);
      let decoded: DecodedIdToken;

      try {
        // Prefer revocation-aware check when IAM permits
        decoded = await adminAuth.verifyIdToken(idToken, true);
      } catch (revErr: any) {
        const msg = String(revErr?.message || revErr?.code || '');
        if (msg.includes('PERMISSION_DENIED') || msg.includes('insufficient permission') || msg.includes('403')) {
          // Fallback to cryptographic JWKS verification (zero IAM required)
          decoded = await adminAuth.verifyIdToken(idToken, false);
        } else {
          throw revErr;
        }
      }

      const provider = decoded.firebase?.sign_in_provider || '';
      if (provider !== 'google.com') {
        return {
          ok: false,
          error: 'Faqat tasdiqlangan Google hisobi orqali kirishga ruxsat beriladi.',
          code: 'unsupported_provider',
        };
      }

      if (!decoded.email || decoded.email_verified !== true) {
        return {
          ok: false,
          error: 'Google hisobingiz elektron pochtasi tasdiqlanmagan (email_verified=false).',
          code: 'email_unverified',
        };
      }

      return {
        ok: true,
        identity: {
          uid: decoded.uid,
          email: decoded.email.toLowerCase(),
          emailVerified: true,
          displayName: decoded.name || decoded.email,
          picture: decoded.picture,
          signInProvider: provider,
        },
      };
    } catch (err: any) {
      return {
        ok: false,
        error: `Google / Firebase ID token tasdiqlanmadi: ${sanitizeErrorMessage(err)}`,
        code: String(err?.code || 'verification_failed'),
      };
    }
  }

  /**
   * Attempts to apply trusted Firebase Auth custom claims `{ role: 'admin', isPermanentAdmin: true }`
   * for the verified permanent owner. Gracefully reports missing `roles/firebaseauth.admin` without failing login.
   */
  async setPermanentAdminCustomClaims(uid: string): Promise<{ ok: boolean; detail: string; missingRole?: string }> {
    const init = this.ensureAdminApp();
    if (!init.ok || !init.app) {
      return { ok: false, detail: init.detail };
    }
    try {
      const adminAuth = getAuth(init.app);
      await adminAuth.setCustomUserClaims(uid, {
        role: 'admin',
        isPermanentAdmin: true,
      });
      return {
        ok: true,
        detail: 'Firebase Auth custom claims (role=admin, isPermanentAdmin=true) o‘rnatildi.',
      };
    } catch (err: any) {
      const isPerm = isPermissionDeniedError(err);
      return {
        ok: false,
        missingRole: isPerm ? 'roles/firebaseauth.admin' : undefined,
        detail: isPerm
          ? "Custom claims o'rnatish uchun Cloud Run Service Account'ga 'roles/firebaseauth.admin' roli kerak."
          : `Custom claims xatoligi: ${sanitizeErrorMessage(err)}`,
      };
    }
  }

  /**
   * Revokes Firebase Auth refresh tokens for the admin UID on logout / global revocation.
   */
  async revokeUserRefreshTokens(uid: string): Promise<{ ok: boolean; detail: string }> {
    const init = this.ensureAdminApp();
    if (!init.ok || !init.app) {
      return { ok: false, detail: init.detail };
    }
    try {
      const adminAuth = getAuth(init.app);
      await adminAuth.revokeRefreshTokens(uid);
      return { ok: true, detail: 'Firebase Auth refresh tokenlari bekor qilindi.' };
    } catch (err: any) {
      return { ok: false, detail: sanitizeErrorMessage(err) };
    }
  }

  /**
   * Runs non-secret live infrastructure, ADC, Firestore, Auth, Storage, and IAM diagnostics.
   * Never exposes private keys, access tokens, service account JSON, or raw instance metadata.
   */
  async runDiagnostics(
    sessionPersistence: ServerFirebaseDiagnostics['sessionPersistence'],
    forceRefresh = false
  ): Promise<ServerFirebaseDiagnostics> {
    const checkedAt = new Date().toISOString();
    const projectInfo = this.getProjectDiscovery();
    const adc = await this.acquireAdcAccessToken();
    const clientCfg = await this.resolvePublicClientConfig(forceRefresh);
    const effectiveProjectId = clientCfg.config.projectId || projectInfo.projectId;
    const adminInit = this.ensureAdminApp(effectiveProjectId || undefined);

    const iamPermissions: IamPermissionDiagnostic[] = [];

    // 1. Firebase Management API / Viewer check
    if (clientCfg.source === 'adc-discovery') {
      iamPermissions.push({
        capability: 'Firebase Web App Auto-Discovery',
        role: 'roles/firebase.viewer',
        status: 'ok',
        detail: 'Cloud Run ADC orqali Web App konfiguratsiyasi muvaffaqiyatli o‘qildi.',
      });
    } else if (clientCfg.discoveryStatus.requiredRole || clientCfg.discoveryStatus.requiredApi) {
      iamPermissions.push({
        capability: 'Firebase Web App Auto-Discovery',
        role: clientCfg.discoveryStatus.requiredRole || 'roles/firebase.viewer',
        status: 'missing_permission',
        detail: clientCfg.discoveryStatus.message,
      });
    } else {
      iamPermissions.push({
        capability: 'Firebase Web App Auto-Discovery',
        role: 'roles/firebase.viewer',
        status: clientCfg.isComplete ? 'ok' : 'unconfigured',
        detail: clientCfg.discoveryStatus.message,
      });
    }

    // 2. Real Firestore Admin READ (system/healthcheck) AND WRITE/READ/DELETE (_diagnostics/phase02_write_probe)
    let firestoreDiag = { ok: false, detail: 'Firebase loyihasi sozlanmagan.' };
    let firestoreReadDiag: { ok: boolean; latencyMs?: number; detail: string } = {
      ok: false,
      detail: 'Firebase loyihasi sozlanmagan.',
    };
    let firestoreWriteDiag: {
      ok: boolean;
      verifiedReadBack?: boolean;
      cleanedUp?: boolean;
      latencyMs?: number;
      detail: string;
    } = {
      ok: false,
      verifiedReadBack: false,
      cleanedUp: false,
      detail: 'Firebase loyihasi sozlanmagan.',
    };

    if (adminInit.ok && adminInit.app && effectiveProjectId) {
      const dbAdmin = this.getAdminFirestore();
      if (dbAdmin) {
        // 2a. Real READ probe: system/healthcheck
        const readStart = Date.now();
        try {
          const hcSnap = await dbAdmin.collection('system').doc('healthcheck').get();
          const readLatency = Date.now() - readStart;
          firestoreReadDiag = {
            ok: true,
            latencyMs: readLatency,
            detail: hcSnap.exists
              ? `system/healthcheck hujjati muvaffaqiyatli o'qildi (${readLatency}ms).`
              : `Firestore o'qish ulanishi tasdiqlandi (${readLatency}ms, healthcheck hujjati hali yaratilmagan).`,
          };
        } catch (err: any) {
          const msg = sanitizeErrorMessage(err);
          const apiDisabled = msg.includes('has not been used in project') || msg.includes('disabled');
          const perm = isPermissionDeniedError(err);
          firestoreReadDiag = {
            ok: false,
            latencyMs: Date.now() - readStart,
            detail: apiDisabled
              ? `Cloud Firestore API (${effectiveProjectId}) loyihada yoqilmagan: firestore.googleapis.com API'ni yoqing.`
              : perm
              ? "Firestore o'qish ruxsati yetishmayapti (PERMISSION_DENIED). Cloud Run Service Account'ga 'roles/datastore.user' bering."
              : `Firestore o'qish xatoligi: ${msg}`,
          };
        }

        // 2b. Real WRITE -> READ-BACK -> DELETE probe on dedicated _diagnostics collection
        const writeStart = Date.now();
        try {
          const probeRef = dbAdmin.collection('_diagnostics').doc('phase02_write_probe');
          const probeToken = `probe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          await probeRef.set({
            probeToken,
            checkedAt,
            databaseId: projectInfo.firestoreDatabaseId,
          });
          const verifySnap = await probeRef.get();
          const verifiedReadBack =
            verifySnap.exists && verifySnap.data()?.probeToken === probeToken;
          await probeRef.delete();
          const writeLatency = Date.now() - writeStart;

          firestoreWriteDiag = {
            ok: verifiedReadBack,
            verifiedReadBack,
            cleanedUp: true,
            latencyMs: writeLatency,
            detail: verifiedReadBack
              ? `Haqiqiy Firestore yozish, qayta o'qish va tozalash testi o'tdi (${writeLatency}ms).`
              : 'Yozilgan test hujjati qayta o‘qishda tasdiqlanmadi.',
          };
        } catch (err: any) {
          const msg = sanitizeErrorMessage(err);
          const apiDisabled = msg.includes('has not been used in project') || msg.includes('disabled');
          const perm = isPermissionDeniedError(err);
          firestoreWriteDiag = {
            ok: false,
            verifiedReadBack: false,
            cleanedUp: false,
            latencyMs: Date.now() - writeStart,
            detail: apiDisabled
              ? `Cloud Firestore API (${effectiveProjectId}) yoqilmaganligi sababli yozish testi bajarilmadi.`
              : perm
              ? "Firestore yozish ruxsati yetishmayapti (PERMISSION_DENIED). 'roles/datastore.user' roli zarur."
              : `Firestore yozish xatoligi: ${msg}`,
          };
        }

        const bothOk = firestoreReadDiag.ok && firestoreWriteDiag.ok;
        firestoreDiag = {
          ok: bothOk,
          detail: bothOk
            ? `Firestore Read & Write to'liq faol (database: ${projectInfo.firestoreDatabaseId}).`
            : firestoreWriteDiag.detail || firestoreReadDiag.detail,
        };

        iamPermissions.push({
          capability: 'Firestore Server Read/Write (Sessions, Surahs & CMS)',
          role: 'roles/datastore.user',
          status: bothOk
            ? 'ok'
            : firestoreReadDiag.detail.includes('PERMISSION_DENIED') ||
              firestoreWriteDiag.detail.includes('PERMISSION_DENIED') ||
              firestoreReadDiag.detail.includes('yoqilmagan')
            ? 'missing_permission'
            : 'error',
          detail: firestoreDiag.detail,
        });
      }
    } else {
      iamPermissions.push({
        capability: 'Firestore Server Read/Write (Sessions, Surahs & CMS)',
        role: 'roles/datastore.user',
        status: 'unconfigured',
        detail: 'Firebase Project ID aniqlangach tekshiriladi.',
      });
    }

    // 3. Firebase Auth Admin connectivity & roles/firebaseauth.admin check
    let authDiag = { ok: false, detail: 'Firebase loyihasi sozlanmagan.' };
    if (adminInit.ok && adminInit.app && effectiveProjectId) {
      try {
        const adminAuth = getAuth(adminInit.app);
        await adminAuth.listUsers(1);
        authDiag = {
          ok: true,
          detail: 'Firebase Authentication Admin SDK faol (custom claims va token bekor qilish tayyor).',
        };
        iamPermissions.push({
          capability: 'Firebase Auth Custom Claims & Refresh Token Revocation',
          role: 'roles/firebaseauth.admin',
          status: 'ok',
          detail: 'Firebase Auth Admin boshqaruv ruxsati tasdiqlandi.',
        });
      } catch (err: any) {
        const perm = isPermissionDeniedError(err);
        authDiag = {
          ok: false,
          detail: perm
            ? "Firebase Auth Admin ruxsati yetishmayapti. ID token tekshiruvi ishlaydi, ammo custom claims va refresh token bekor qilish uchun 'roles/firebaseauth.admin' kerak."
            : `Firebase Auth diagnostikasi: ${sanitizeErrorMessage(err)}`,
        };
        iamPermissions.push({
          capability: 'Firebase Auth Custom Claims & Refresh Token Revocation',
          role: 'roles/firebaseauth.admin',
          status: perm ? 'missing_permission' : 'error',
          detail: authDiag.detail,
        });
      }
    } else {
      iamPermissions.push({
        capability: 'Firebase Auth Custom Claims & Refresh Token Revocation',
        role: 'roles/firebaseauth.admin',
        status: 'unconfigured',
        detail: 'Firebase Project ID aniqlangach tekshiriladi.',
      });
    }

    // 4. Firebase Storage bucket check (non-destructive)
    let storageDiag = {
      ok: false,
      detail: 'Storage bucket aniqlanmagan.',
    };
    const bucketName = clientCfg.config.storageBucket;
    if (bucketName) {
      storageDiag = {
        ok: true,
        detail: `Storage bucket sozlangan: ${bucketName} (yuklash huquqlari storage.rules orqali nazorat qilinadi).`,
      };
    }

    if (firestoreDiag.ok && clientCfg.isComplete) {
      this.lastSuccessfulCheckAt = checkedAt;
    }

    return {
      checkedAt,
      runtime: {
        environment: this.isCloudRun() ? 'cloud-run' : 'local-development',
        serviceName: this.env.K_SERVICE || null,
        revision: this.env.K_REVISION || null,
        adcAvailable: adc.ok,
        adcDetail: adc.detail,
        serviceAccountStatus: this.isCloudRun()
          ? adc.ok
            ? `Cloud Run biriktirilgan xizmat hisobi (ADC faol · ${this.env.K_SERVICE || 'service'})`
            : 'Cloud Run xizmat hisobi ADC tokeni olinmadi'
          : adc.ok
          ? 'Lokal gcloud ADC biriktirilgan'
          : 'Lokal muhit (Cloud Run xizmat hisobi biriktirilmagan)',
      },
      project: {
        projectId: effectiveProjectId,
        projectIdSource: projectInfo.source,
        firestoreDatabaseId: projectInfo.firestoreDatabaseId,
        configSource: clientCfg.source,
        webAppConfigured: clientCfg.isComplete,
        webAppDiscoveryMessage: clientCfg.discoveryStatus.message,
      },
      services: {
        firebaseAdminSdk: { ok: adminInit.ok, detail: adminInit.detail },
        firebaseAuth: authDiag,
        firestore: firestoreDiag,
        firestoreRead: firestoreReadDiag,
        firestoreWrite: firestoreWriteDiag,
        storage: storageDiag,
      },
      iamPermissions,
      sessionPersistence: {
        mode: sessionPersistence.mode,
        restartSafe: sessionPersistence.restartSafe,
        detail: sessionPersistence.detail,
      },
    };
  }

  getLastSuccessfulCheckAt(): string | null {
    return this.lastSuccessfulCheckAt;
  }
}

export function isPermissionDeniedError(err: any): boolean {
  const code = String(err?.code ?? '');
  const msg = String(err?.message ?? '');
  return (
    code === '7' ||
    code.includes('permission-denied') ||
    code.includes('insufficient-permission') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('403')
  );
}

export function sanitizeErrorMessage(err: any): string {
  const raw = String(err?.message || err || 'Noma’lum xatolik');
  // Strip any accidental bearer tokens or private key blocks
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?-----END [A-Z ]+-----/g, '[REDACTED_KEY]')
    .slice(0, 260);
}
