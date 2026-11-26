/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Secure Zero-Secrets Admin Auth & Diagnostic Router
 *
 * - Single permanent owner authenticated via verified Google / Firebase Auth ID tokens.
 * - One-time owner bootstrap (via optional non-secret ADMIN_OWNER_EMAIL or Cloud Run log code).
 * - HttpOnly, Secure, SameSite=None; Partitioned cookies (no sessionToken in JSON, no localStorage).
 * - Persistent restart-safe session revocation + global revoke-all + CSRF protection.
 * - Spoof-resistant rate limiting with trusted-proxy handling.
 */

import express, { type Request, type Response, type Router } from 'express';
import {
  BootstrapChallengeManager,
  RateLimiter,
  clearSessionCookie,
  extractSessionCookie,
  getClientIp,
  isSecureRequest,
  resolveTrustedProxy,
  setNoStoreSecurityHeaders,
  setSessionCookie,
  verifyCsrfProtection,
  type TrustedProxyConfig,
} from './security';
import {
  FirebaseAdminRuntime,
  type FirebaseClientConfigResult,
  type ServerFirebaseDiagnostics,
  type VerifiedGoogleIdentity,
} from './firebaseAdmin';
import {
  AdminSessionManager,
  SESSION_DURATION_MS,
  type PermanentAdminOwnerRecord,
} from './sessionStore';

export interface AdminRouterDependencies {
  firebaseRuntime: FirebaseAdminRuntime;
  sessionManager: AdminSessionManager;
  bootstrapChallenge: BootstrapChallengeManager;
  rateLimiter?: RateLimiter;
  env?: NodeJS.ProcessEnv;
  trustedProxy?: TrustedProxyConfig;
  /** Optional injectable verifier for automated tests */
  verifyIdTokenOverride?: (idToken: string) => Promise<{
    ok: boolean;
    identity?: VerifiedGoogleIdentity;
    error?: string;
    code?: string;
  }>;
  /** Optional clock override for deterministic expiry tests */
  now?: () => number;
}

export function createAdminApiRouter(deps: AdminRouterDependencies): Router {
  const router = express.Router();
  const env = deps.env ?? process.env;
  const trustedProxy = deps.trustedProxy ?? resolveTrustedProxy(env);
  const rateLimiter = deps.rateLimiter ?? new RateLimiter(8, 5 * 60 * 1000);
  const getNow = deps.now ?? (() => Date.now());

  const verifyIdToken = (token: string) =>
    deps.verifyIdTokenOverride
      ? deps.verifyIdTokenOverride(token)
      : deps.firebaseRuntime.verifyGoogleFirebaseIdToken(token);

  const getConfiguredOwnerEmail = (): string => {
    const raw = (env.ADMIN_OWNER_EMAIL || '').trim().toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : '';
  };

  // Enforce no-store headers on all admin endpoints
  router.use('/admin', (_req, res, next) => {
    setNoStoreSecurityHeaders(res);
    next();
  });

  // --------------------------------------------------------------------------
  // 1. Public Runtime Firebase Web App Config (Non-Secret Discovery Endpoint)
  // --------------------------------------------------------------------------
  router.get('/firebase-config', async (_req: Request, res: Response) => {
    try {
      const result: FirebaseClientConfigResult =
        await deps.firebaseRuntime.resolvePublicClientConfig(false);

      res.setHeader('Cache-Control', 'private, max-age=60');
      res.status(200).json({
        config: result.config,
        source: result.source,
        missingKeys: result.missingKeys,
        invalidKeys: result.invalidKeys,
        isComplete: result.isComplete,
        discoveryStatus: {
          attempted: result.discoveryStatus.attempted,
          succeeded: result.discoveryStatus.succeeded,
          message: result.discoveryStatus.message,
        },
      });
    } catch {
      res.status(500).json({
        config: {
          apiKey: '',
          authDomain: '',
          projectId: '',
          storageBucket: '',
          messagingSenderId: '',
          appId: '',
        },
        source: 'none',
        missingKeys: [
          'VITE_FIREBASE_API_KEY',
          'VITE_FIREBASE_AUTH_DOMAIN',
          'VITE_FIREBASE_PROJECT_ID',
          'VITE_FIREBASE_STORAGE_BUCKET',
          'VITE_FIREBASE_MESSAGING_SENDER_ID',
          'VITE_FIREBASE_APP_ID',
        ],
        invalidKeys: [],
        isComplete: false,
        discoveryStatus: {
          attempted: true,
          succeeded: false,
          message: 'Firebase konfiguratsiyasini aniqlashda server xatoligi yuz berdi.',
        },
      });
    }
  });

  // --------------------------------------------------------------------------
  // 2. Minimal Public Admin Readiness Status (Never leaks owner email or metadata)
  // --------------------------------------------------------------------------
  router.get('/admin/status', async (_req: Request, res: Response) => {
    try {
      const [cfgResult, owner] = await Promise.all([
        deps.firebaseRuntime.resolvePublicClientConfig(false),
        deps.sessionManager.getBackend().getOwner(),
      ]);

      const ownerConfigured = Boolean(owner && owner.isActive);
      const configuredOwnerEmail = getConfiguredOwnerEmail();
      let bootstrapMethod: 'owner_email' | 'bootstrap_code' | 'locked' = 'locked';

      if (!ownerConfigured) {
        if (configuredOwnerEmail) {
          bootstrapMethod = 'owner_email';
        } else {
          bootstrapMethod = 'bootstrap_code';
          // Lazily issue one-time Cloud Run log challenge (never returned in HTTP response)
          const issued = deps.bootstrapChallenge.issueChallenge(getNow());
          if (issued.issued && issued.plaintextCode) {
            console.info(
              `[ODILJON QORI ADMIN BOOTSTRAP] One-time owner bootstrap code (expires in 15m): ${issued.plaintextCode}`
            );
          }
        }
      }

      res.status(200).json({
        authProvider: 'firebase-google',
        firebaseConfigured: cfgResult.isComplete,
        configSource: cfgResult.source,
        ownerConfigured,
        bootstrapRequired: !ownerConfigured,
        bootstrapMethod,
        discoveryMessage: cfgResult.isComplete
          ? undefined
          : cfgResult.discoveryStatus.message,
      });
    } catch {
      res.status(500).json({
        authProvider: 'firebase-google',
        firebaseConfigured: false,
        configSource: 'none',
        ownerConfigured: false,
        bootstrapRequired: false,
        bootstrapMethod: 'locked',
        discoveryMessage: 'Admin holatini tekshirishda server xatoligi yuz berdi.',
      });
    }
  });

  // --------------------------------------------------------------------------
  // 3. One-Time First-Administrator Owner Bootstrap (Locked Permanently After Claim)
  // --------------------------------------------------------------------------
  router.post('/admin/bootstrap', async (req: Request, res: Response) => {
    const csrf = verifyCsrfProtection(req, {
      trustProxyHops: trustedProxy.trustProxyHops,
    });
    if (!csrf.ok) {
      res.status(403).json({ authenticated: false, error: csrf.error });
      return;
    }

    const ip = getClientIp(req, trustedProxy.trustProxyHops);
    const rateKey = `bootstrap:${ip}`;
    const rate = rateLimiter.check(rateKey, getNow());
    if (!rate.allowed) {
      res.status(429).json({
        authenticated: false,
        error: `Juda ko'p urinishlar. ${rate.retryAfterSec} soniyadan keyin qayta urinib ko'ring.`,
      });
      return;
    }

    const existingOwner = await deps.sessionManager.getBackend().getOwner();
    if (existingOwner) {
      res.status(403).json({
        authenticated: false,
        error:
          "Ruxsat berilmadi: Bosh administrator allaqachon tasdiqlangan. Qayta bootstrap qilish taqiqlangan.",
      });
      return;
    }

    const { idToken, bootstrapCode } = req.body || {};
    if (typeof idToken !== 'string' || !idToken.trim()) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(400).json({
        authenticated: false,
        error: 'Tasdiqlangan Google hisobi (Firebase ID token) talab qilinadi.',
      });
      return;
    }

    const verified = await verifyIdToken(idToken.trim());
    if (!verified.ok || !verified.identity) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(401).json({
        authenticated: false,
        error: verified.error || 'Google shaxsi tasdiqlanmadi.',
      });
      return;
    }

    if (!verified.identity.emailVerified) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(403).json({
        authenticated: false,
        error: 'Ruxsat berilmadi: Faqat email manzili tasdiqlangan Google hisobi qabul qilinadi.',
      });
      return;
    }

    // Enforce verified owner identity BEFORE granting admin privileges:
    // Path A: Exact match with configured non-secret ADMIN_OWNER_EMAIL
    // Path B: Valid single-use Cloud Run server-log bootstrap code
    const configuredOwnerEmail = getConfiguredOwnerEmail();
    if (configuredOwnerEmail) {
      if (verified.identity.email.toLowerCase() !== configuredOwnerEmail) {
        rateLimiter.recordFailure(rateKey, getNow());
        res.status(403).json({
          authenticated: false,
          error:
            "Ruxsat berilmadi: Ushbu Google hisobi tizim egasi (ADMIN_OWNER_EMAIL) sifatida ro'yxatdan o'tmagan.",
        });
        return;
      }
    } else {
      const providedCode = typeof bootstrapCode === 'string' ? bootstrapCode : '';
      const codeCheck = deps.bootstrapChallenge.verifyAndConsume(providedCode, getNow());
      if (!codeCheck.ok) {
        rateLimiter.recordFailure(rateKey, getNow());
        res.status(403).json({
          authenticated: false,
          error:
            codeCheck.reason === 'expired'
              ? 'Bir martalik bootstrap kodi muddati tugagan. Sahifani yangilab, Cloud Run loglaridan yangi kodni oling.'
              : codeCheck.reason === 'locked'
              ? 'Bootstrap kodi juda ko‘p noto‘g‘ri urinish sababli bloklandi.'
              : "Bir martalik server tasdiqlash kodi noto'g'ri. Cloud Run loglaridagi kodni tekshiring.",
        });
        return;
      }
    }

    const nowMs = getNow();
    const nowIso = new Date(nowMs).toISOString();
    const newOwner: PermanentAdminOwnerRecord = {
      uid: verified.identity.uid,
      email: verified.identity.email,
      displayName: verified.identity.displayName,
      role: 'admin',
      isPermanentOwner: true,
      isActive: true,
      tokenVersion: 1,
      bootstrappedAt: nowIso,
      updatedAt: nowIso,
    };

    const claimResult = await deps.sessionManager.getBackend().claimOwnerOnce(newOwner);
    if (!claimResult.created) {
      res.status(403).json({
        authenticated: false,
        error: 'Bosh administrator allaqachon boshqa jarayonda biriktirilgan.',
      });
      return;
    }

    deps.bootstrapChallenge.markConsumed();
    rateLimiter.reset(rateKey);

    // Best-effort Firebase Auth custom claims assignment (gracefully reports missing roles/firebaseauth.admin)
    const claimsResult = await deps.firebaseRuntime.setPermanentAdminCustomClaims(newOwner.uid);

    const { cookieToken, session } = await deps.sessionManager.createSession(newOwner, nowMs);
    const secure = isSecureRequest(req, trustedProxy.trustProxyHops);
    setSessionCookie(res, cookieToken, SESSION_DURATION_MS, secure);

    // NEVER return cookieToken/sessionToken in JSON body
    res.status(201).json({
      authenticated: true,
      bootstrapped: true,
      message: 'Bosh administrator muvaffaqiyatli tasdiqlandi va biriktirildi.',
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      claimsApplied: claimsResult.ok,
      claimsDiagnostic: claimsResult.detail,
      admin: {
        uid: newOwner.uid,
        email: newOwner.email,
        displayName: newOwner.displayName,
        role: 'admin',
        isActive: true,
      },
    });
  });

  // --------------------------------------------------------------------------
  // 4. Verified Permanent Owner Google Sign-In
  // --------------------------------------------------------------------------
  router.post('/admin/login', async (req: Request, res: Response) => {
    const csrf = verifyCsrfProtection(req, {
      trustProxyHops: trustedProxy.trustProxyHops,
    });
    if (!csrf.ok) {
      res.status(403).json({ authenticated: false, error: csrf.error });
      return;
    }

    const ip = getClientIp(req, trustedProxy.trustProxyHops);
    const rateKey = `login:${ip}`;
    const rate = rateLimiter.check(rateKey, getNow());
    if (!rate.allowed) {
      res.status(429).json({
        authenticated: false,
        error: `Juda ko'p noto'g'ri urinishlar. ${rate.retryAfterSec} soniyadan keyin qayta urinib ko'ring.`,
      });
      return;
    }

    const { idToken } = req.body || {};
    if (typeof idToken !== 'string' || !idToken.trim()) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(400).json({
        authenticated: false,
        error: 'Google orqali tasdiqlangan Firebase ID tokeni talab qilinadi.',
      });
      return;
    }

    const owner = await deps.sessionManager.getBackend().getOwner();
    if (!owner) {
      res.status(409).json({
        authenticated: false,
        bootstrapRequired: true,
        error: 'Tizimda hali bosh administrator biriktirilmagan. Avval bir martalik bootstrap jarayonini bajaring.',
      });
      return;
    }

    if (!owner.isActive) {
      res.status(403).json({
        authenticated: false,
        error: 'Administrator hisobi faol emas.',
      });
      return;
    }

    const verified = await verifyIdToken(idToken.trim());
    if (!verified.ok || !verified.identity) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(401).json({
        authenticated: false,
        error: verified.error || 'Google shaxsi tasdiqlanmadi.',
      });
      return;
    }

    if (!verified.identity.emailVerified) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(403).json({
        authenticated: false,
        error: 'Ruxsat berilmadi: Email manzili tasdiqlanmagan Google hisobi qabul qilinmaydi.',
      });
      return;
    }

    // Strict Single Permanent Owner check: reject ANY other Google user immediately
    if (
      verified.identity.uid !== owner.uid ||
      verified.identity.email.toLowerCase() !== owner.email.toLowerCase()
    ) {
      rateLimiter.recordFailure(rateKey, getNow());
      res.status(403).json({
        authenticated: false,
        error: "Ruxsat berilmadi: Ushbu Google hisobi yagona doimiy administrator emas.",
      });
      return;
    }

    rateLimiter.reset(rateKey);

    const nowMs = getNow();
    const { cookieToken, session } = await deps.sessionManager.createSession(owner, nowMs);
    const secure = isSecureRequest(req, trustedProxy.trustProxyHops);
    setSessionCookie(res, cookieToken, SESSION_DURATION_MS, secure);

    // Ensure custom claims are synced if possible
    const claimsResult = await deps.firebaseRuntime.setPermanentAdminCustomClaims(owner.uid);

    res.status(200).json({
      authenticated: true,
      message: 'Tizimga muvaffaqiyatli kirdingiz.',
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      claimsApplied: claimsResult.ok,
      claimsDiagnostic: claimsResult.detail,
      admin: {
        uid: owner.uid,
        email: owner.email,
        displayName: owner.displayName,
        role: 'admin',
        isActive: true,
      },
    });
  });

  // --------------------------------------------------------------------------
  // 5. Verify Active Admin Session (HttpOnly Cookie Only, Fail-Closed)
  // --------------------------------------------------------------------------
  router.get('/admin/session', async (req: Request, res: Response) => {
    const cookieToken = extractSessionCookie(req);
    const result = await deps.sessionManager.verifyCookieToken(cookieToken, getNow());

    if (!result.valid || !result.session) {
      const secure = isSecureRequest(req, trustedProxy.trustProxyHops);
      if (cookieToken) {
        clearSessionCookie(res, secure);
      }
      res.status(401).json({
        authenticated: false,
        reason: result.reason || 'invalid_session',
        error:
          result.reason === 'expired'
            ? 'Sessiya muddati tugadi. Iltimos, Google hisobingiz bilan qaytadan kiring.'
            : 'Yaroqsiz yoki bekor qilingan sessiya. Iltimos, qaytadan tizimga kiring.',
      });
      return;
    }

    res.status(200).json({
      authenticated: true,
      csrfToken: result.session.csrfToken,
      expiresAt: result.session.expiresAt,
      admin: {
        uid: result.session.uid,
        email: result.session.email,
        displayName: result.session.displayName,
        role: 'admin',
        isActive: true,
      },
    });
  });

  // --------------------------------------------------------------------------
  // 6. Logout & Persistent Session Revocation
  // --------------------------------------------------------------------------
  router.post('/admin/logout', async (req: Request, res: Response) => {
    const cookieToken = extractSessionCookie(req);
    const verification = await deps.sessionManager.verifyCookieToken(cookieToken, getNow());

    const csrf = verifyCsrfProtection(req, {
      trustProxyHops: trustedProxy.trustProxyHops,
      expectedCsrfToken: verification.session?.csrfToken,
      requireCsrfToken: Boolean(verification.valid && verification.session),
    });

    if (!csrf.ok) {
      res.status(403).json({ success: false, error: csrf.error });
      return;
    }

    const revoked = await deps.sessionManager.revokeCookieToken(cookieToken, getNow());
    if (revoked.uid) {
      await deps.firebaseRuntime.revokeUserRefreshTokens(revoked.uid).catch(() => {});
    }

    const secure = isSecureRequest(req, trustedProxy.trustProxyHops);
    clearSessionCookie(res, secure);

    res.status(200).json({
      success: true,
      message: 'Tizimdan muvaffaqiyatli chiqildi va sessiya butunlay bekor qilindi.',
    });
  });

  // --------------------------------------------------------------------------
  // 7. Global Revoke-All Sessions (Survives Restarts & Multi-Instance Cloud Run)
  // --------------------------------------------------------------------------
  router.post('/admin/sessions/revoke-all', async (req: Request, res: Response) => {
    const cookieToken = extractSessionCookie(req);
    const verification = await deps.sessionManager.verifyCookieToken(cookieToken, getNow());
    if (!verification.valid || !verification.session) {
      res.status(401).json({
        success: false,
        error: 'Avtorizatsiya talab qilinadi.',
      });
      return;
    }

    const csrf = verifyCsrfProtection(req, {
      trustProxyHops: trustedProxy.trustProxyHops,
      expectedCsrfToken: verification.session.csrfToken,
      requireCsrfToken: true,
    });
    if (!csrf.ok) {
      res.status(403).json({ success: false, error: csrf.error });
      return;
    }

    const result = await deps.sessionManager.revokeAllForOwner(verification.session.uid, getNow());
    await deps.firebaseRuntime.revokeUserRefreshTokens(verification.session.uid).catch(() => {});

    const secure = isSecureRequest(req, trustedProxy.trustProxyHops);
    clearSessionCookie(res, secure);

    res.status(200).json({
      success: true,
      revokedSessions: result.revokedCount,
      message: 'Barcha faol admin sessiyalari global miqyosda bekor qilindi.',
    });
  });

  // --------------------------------------------------------------------------
  // 8. Authenticated Admin Diagnostics (Zero Private Keys / Zero Secrets)
  // --------------------------------------------------------------------------
  const requireAdminSession = async (req: Request, res: Response) => {
    const cookieToken = extractSessionCookie(req);
    const verification = await deps.sessionManager.verifyCookieToken(cookieToken, getNow());
    if (!verification.valid || !verification.session) {
      res.status(401).json({
        authenticated: false,
        error: 'Diagnostikani ko‘rish uchun tasdiqlangan admin sessiyasi talab qilinadi.',
      });
      return null;
    }
    return verification.session;
  };

  router.get('/admin/diagnostics', async (req: Request, res: Response) => {
    const session = await requireAdminSession(req, res);
    if (!session) return;

    const backend = deps.sessionManager.getBackend();
    const diag: ServerFirebaseDiagnostics = await deps.firebaseRuntime.runDiagnostics(
      {
        mode: backend.mode,
        restartSafe: backend.restartSafe,
        detail: backend.detail,
      },
      false
    );

    res.status(200).json({
      ...diag,
      lastSuccessfulCheckAt: deps.firebaseRuntime.getLastSuccessfulCheckAt(),
    });
  });

  router.post('/admin/diagnostics/refresh', async (req: Request, res: Response) => {
    const session = await requireAdminSession(req, res);
    if (!session) return;

    const csrf = verifyCsrfProtection(req, {
      trustProxyHops: trustedProxy.trustProxyHops,
      expectedCsrfToken: session.csrfToken,
      requireCsrfToken: true,
    });
    if (!csrf.ok) {
      res.status(403).json({ success: false, error: csrf.error });
      return;
    }

    const backend = deps.sessionManager.getBackend();
    const diag: ServerFirebaseDiagnostics = await deps.firebaseRuntime.runDiagnostics(
      {
        mode: backend.mode,
        restartSafe: backend.restartSafe,
        detail: backend.detail,
      },
      true
    );

    res.status(200).json({
      ...diag,
      lastSuccessfulCheckAt: deps.firebaseRuntime.getLastSuccessfulCheckAt(),
    });
  });

  // --------------------------------------------------------------------------
  // 9. Explicitly Forbid Public Registration & Additional Admin Creation
  // --------------------------------------------------------------------------
  const forbidAdminCreation = (_req: Request, res: Response) => {
    res.status(403).json({
      success: false,
      error:
        "Ruxsat berilmadi: Tizimda faqat bitta doimiy bosh administrator mavjud. Yangi admin qo'shish qat'iyan taqiqlangan.",
    });
  };
  router.all('/admin/register', forbidAdminCreation);
  router.all('/admin/create', forbidAdminCreation);
  router.all('/admin/users', forbidAdminCreation);

  return router;
}
