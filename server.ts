/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Zero-Manual-Secrets Express Server
 *
 * Uses Google Cloud Application Default Credentials (ADC) natively on Cloud Run.
 * Zero manual Service Account keys, zero hardcoded admin passwords, zero static session secrets.
 */

import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import {
  BootstrapChallengeManager,
  RateLimiter,
  resolveTrustedProxy,
} from './src/server/security';
import { FirebaseAdminRuntime } from './src/server/firebaseAdmin';
import {
  AdminSessionManager,
  FailClosedCloudMemoryStore,
  FirestoreAdminStore,
  LocalDevFileAdminStore,
  type AdminPersistenceBackend,
} from './src/server/sessionStore';
import { createAdminApiRouter } from './src/server/adminAuthRoutes';
import { createAiAssistantRouter } from './src/server/aiAssistantRoutes';
import { createCmsRouter } from './src/server/cmsRoutes';

const PORT = Number(process.env.PORT) || 3000;

async function selectPersistenceBackend(
  firebaseRuntime: FirebaseAdminRuntime,
  isCloudRun: boolean
): Promise<AdminPersistenceBackend> {
  try {
    const cfg = await firebaseRuntime.resolvePublicClientConfig(false);
    const projectId = cfg.config.projectId || firebaseRuntime.getProjectDiscovery().projectId;

    if (projectId) {
      const init = firebaseRuntime.ensureAdminApp(projectId);
      if (init.ok) {
        const dbAdmin = firebaseRuntime.getAdminFirestore();
        if (dbAdmin) {
          // Verify real Firestore Admin IAM before binding FirestoreAdminStore
          await Promise.race([
            dbAdmin.collection('system').doc('healthcheck').get(),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Firestore Admin probe timeout')), 3500)
            ),
          ]);
          return new FirestoreAdminStore(dbAdmin);
        }
      }
    }
  } catch (err: any) {
    console.info(
      `[ODILJON QORI] Firestore Admin persistence unavailable at startup (${err?.code || 'fallback'}): switching to ${
        isCloudRun ? 'fail-closed Cloud Run memory store' : 'local-dev persistent file store'
      }.`
    );
  }

  return isCloudRun ? new FailClosedCloudMemoryStore() : new LocalDevFileAdminStore();
}

async function startServer() {
  const app = express();
  const trustedProxy = resolveTrustedProxy(process.env);

  // Configure Express trusted proxy strictly (1 hop on Cloud Run GFE, disabled on direct local dev)
  app.set('trust proxy', trustedProxy.trustProxyHops);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const firebaseRuntime = new FirebaseAdminRuntime();
  const persistenceBackend = await selectPersistenceBackend(
    firebaseRuntime,
    trustedProxy.isCloudRun
  );
  const sessionManager = new AdminSessionManager(persistenceBackend);
  const bootstrapChallenge = new BootstrapChallengeManager();
  const rateLimiter = new RateLimiter(8, 5 * 60 * 1000);

  // Mount zero-manual-secrets Firebase config, Admin auth, bootstrap, and diagnostics API
  app.use(
    '/api',
    createAdminApiRouter({
      firebaseRuntime,
      sessionManager,
      bootstrapChallenge,
      rateLimiter,
      trustedProxy,
    })
  );

  // Mount server-side AI Quran Study Assistant (@google/genai)
  app.use('/api/ai', createAiAssistantRouter({ trustedProxy }));

  // Mount verified Quran text proxy & Admin CMS endpoints
  app.use(
    '/api',
    createCmsRouter({
      firebaseRuntime,
      sessionManager,
      trustedProxy,
    })
  );

  // Vite Middleware (Dev) or Static Assets (Production)
  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[ODILJON QORI QUR'ON] Server running on http://0.0.0.0:${PORT} (mode: ${
        trustedProxy.isCloudRun ? 'cloud-run' : 'local-dev'
      }, sessionStore: ${persistenceBackend.mode})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
