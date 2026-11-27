/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Verified Quran Text Proxy & Real Admin CMS Backend Router
 *
 * Provides:
 *  - GET  /api/quran/surah/:number  -> Authentic verified Uthmani + Uzbek translation (cached + admin overrides merged)
 *  - GET  /api/cms/qaris            -> Qari profiles
 *  - POST /api/cms/qaris            -> Admin-protected create/update Qari profile
 *  - GET  /api/cms/prayer-overrides -> Admin-protected manual prayer time overrides (never auto-overwritten)
 *  - PUT  /api/cms/prayer-overrides/:cityId -> Admin-protected save override
 *  - DELETE /api/cms/prayer-overrides/:cityId -> Admin-protected delete override
 *  - GET  /api/cms/education        -> Published Tajwid & Hifz educational lessons
 *  - PUT  /api/cms/education/:id    -> Admin-protected upsert lesson
 *  - DELETE /api/cms/education/:id  -> Admin-protected delete lesson
 *  - GET  /api/cms/analytics        -> Admin-protected real platform metrics
 */

import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Firestore } from 'firebase-admin/firestore';
import type {
  Ayah,
  EducationLesson,
  PrayerTimeOverride,
  QariProfile,
} from '../types/quran';
import { VERIFIED_SURAHS_AYAHS } from '../data/ayahsSample';
import { TAJWID_RULES } from '../data/islamicEcosystemData';
import type { FirebaseAdminRuntime } from './firebaseAdmin';
import type { AdminSessionManager } from './sessionStore';
import {
  SESSION_COOKIE_NAME,
  parseCookieHeader,
  verifyCsrfProtection,
  type TrustedProxyConfig,
} from './security';

interface CmsStateFile {
  qaris: QariProfile[];
  prayerOverrides: Record<string, PrayerTimeOverride>;
  education: EducationLesson[];
}

const DEFAULT_QARIS: QariProfile[] = [
  {
    id: 'odiljon-qori',
    name: 'Odiljon Qori',
    riwayah: 'Hafs an Osim',
    country: "O'zbekiston",
    bio: "ODILJON QORI rasmiy raqamli Qur'on ekotizimining asosiy qorisi. Barcha 114 sura tilovatlari bosqichma-bosqich tekshirilib yuklanadi.",
    isPrimary: true,
    updatedAt: new Date().toISOString(),
  },
];

const DEFAULT_EDUCATION: EducationLesson[] = TAJWID_RULES.map((rule) => ({
  id: rule.id,
  category: 'tajwid',
  title: rule.title,
  arabicTitle: rule.arabicTitle,
  letters: rule.letters,
  summary: rule.summary,
  exampleArabic: rule.exampleArabic,
  exampleNote: rule.exampleNote,
  isPublished: true,
  updatedAt: new Date().toISOString(),
}));

const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function getLocalCmsFilePath(): string {
  return path.join(os.tmpdir(), 'odiljon-qori-cms-dev-state.json');
}

function readLocalCmsState(): CmsStateFile {
  const filePath = getLocalCmsFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as Partial<CmsStateFile>;
      return {
        qaris: Array.isArray(parsed.qaris) && parsed.qaris.length > 0 ? parsed.qaris : DEFAULT_QARIS,
        prayerOverrides: parsed.prayerOverrides && typeof parsed.prayerOverrides === 'object' ? parsed.prayerOverrides : {},
        education:
          Array.isArray(parsed.education) && parsed.education.length > 0
            ? parsed.education
            : DEFAULT_EDUCATION,
      };
    }
  } catch {
    // fallback to defaults
  }
  return {
    qaris: DEFAULT_QARIS,
    prayerOverrides: {},
    education: DEFAULT_EDUCATION,
  };
}

function writeLocalCmsState(state: CmsStateFile): void {
  const filePath = getLocalCmsFilePath();
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), { mode: 0o600 });
}

export interface CmsRouterDeps {
  firebaseRuntime: FirebaseAdminRuntime;
  sessionManager: AdminSessionManager;
  trustedProxy: TrustedProxyConfig;
}

interface VerifiedSurahCacheEntry {
  ayahs: Ayah[];
  source: string;
  fetchedAt: number;
}

export function createCmsRouter(deps: CmsRouterDeps): express.Router {
  const router = express.Router();
  const surahTextCache = new Map<number, VerifiedSurahCacheEntry>();

  const getFirestoreIfWritable = (): Firestore | null => {
    if (deps.sessionManager.getBackend().mode !== 'firestore') {
      return null;
    }
    return deps.firebaseRuntime.getAdminFirestore();
  };

  // Middleware: enforce verified permanent admin session + CSRF on write routes
  const requireVerifiedAdmin = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    const verified = await deps.sessionManager.verifyCookieToken(token);
    if (!verified.valid || !verified.session) {
      res.status(401).json({
        ok: false,
        error: "Admin sessiyasi tasdiqlanmadi. Iltimos, qaytadan kiring.",
      });
      return;
    }

    if (verified.session.passwordChangeRequired) {
      res.status(428).json({
        ok: false,
        code: 'PASSWORD_ROTATION_REQUIRED',
        error: "Dastlabki parolni almashtirmasdan CMS va zaxira amallarini bajarib bo'lmaydi.",
      });
      return;
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const csrf = verifyCsrfProtection(req, {
        trustProxyHops: deps.trustedProxy.trustProxyHops,
        expectedCsrfToken: verified.session.csrfToken,
        requireCsrfToken: true,
      });
      if (!csrf.ok) {
        res.status(403).json({
          ok: false,
          error: csrf.error || 'CSRF tekshiruvi rad etildi.',
        });
        return;
      }
    }

    (req as any).adminActor = verified.session;
    next();
  };

  // =========================================================================
  // 1. VERIFIED QURAN TEXT ENDPOINT (ALL 114 SURAHS, AUTHENTIC UTHMANI + UZBEK)
  // =========================================================================
  router.get('/quran/surah/:number', async (req: Request, res: Response) => {
    const surahNumber = Number(req.params.number);
    if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
      res.status(400).json({ ok: false, error: "Sura raqami 1 dan 114 gacha bo'lishi shart." });
      return;
    }

    // 1. Check in-memory server cache (24 hours TTL)
    const cached = surahTextCache.get(surahNumber);
    if (cached && Date.now() - cached.fetchedAt < 24 * 60 * 60 * 1000) {
      res.json({
        ok: true,
        surahNumber,
        verified: true,
        source: cached.source,
        ayahs: cached.ayahs,
      });
      return;
    }

    // 2. Check Firestore admin-saved ayahs first if Firestore Admin is connected
    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      try {
        const snap = await dbAdmin
          .collection('surahs')
          .doc(String(surahNumber))
          .collection('ayahs')
          .get();
        if (!snap.empty) {
          const firestoreAyahs = snap.docs
            .map((d) => d.data() as Ayah)
            .filter((a) => a && typeof a.textArabic === 'string' && !a.textArabic.startsWith('['))
            .sort((a, b) => a.ayahNumber - b.ayahNumber);
          if (firestoreAyahs.length > 0) {
            surahTextCache.set(surahNumber, {
              ayahs: firestoreAyahs,
              source: 'Firestore (Admin tasdiqlangan matn)',
              fetchedAt: Date.now(),
            });
            res.json({
              ok: true,
              surahNumber,
              verified: true,
              source: 'Firestore (Admin tasdiqlangan matn)',
              ayahs: firestoreAyahs,
            });
            return;
          }
        }
      } catch {
        // Proceed to verified upstream source
      }
    }

    // 3. Fetch authentic verified Uthmani script + Uzbek translation + transliteration from api.alquran.cloud
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const apiUrl = `https://api.alquran.cloud/v1/surah/${surahNumber}/editions/quran-uthmani,uz.sodik,en.transliteration`;
      const upstream = await fetch(apiUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timer);

      if (!upstream.ok) {
        throw new Error(`Upstream HTTP ${upstream.status}`);
      }

      const payload = (await upstream.json()) as {
        code?: number;
        data?: Array<{
          edition?: { identifier?: string };
          ayahs?: Array<{
            numberInSurah: number;
            text: string;
            juz: number;
            page: number;
            sajda?: boolean | object;
          }>;
        }>;
      };

      const editions = Array.isArray(payload.data) ? payload.data : [];
      const arabicEdition = editions.find((e) => e.edition?.identifier === 'quran-uthmani') || editions[0];
      const uzbekEdition = editions.find((e) => e.edition?.identifier === 'uz.sodik') || editions[1];
      const translitEdition =
        editions.find((e) => e.edition?.identifier === 'en.transliteration') || editions[2];

      if (!arabicEdition?.ayahs || arabicEdition.ayahs.length === 0) {
        throw new Error('Empty Uthmani payload');
      }

      const localVerified = VERIFIED_SURAHS_AYAHS[surahNumber] || [];
      const ayahs: Ayah[] = arabicEdition.ayahs.map((arAyah, idx) => {
        const localMatch = localVerified.find((a) => a.ayahNumber === arAyah.numberInSurah);
        // Strip leading Bismillah from Ayah 1 for non-Fatiha/non-Tawbah surahs if upstream prepends it
        let cleanArabic = arAyah.text.trim();
        const bismillahPrefix = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
        if (surahNumber !== 1 && surahNumber !== 9 && arAyah.numberInSurah === 1 && cleanArabic.startsWith(bismillahPrefix)) {
          cleanArabic = cleanArabic.slice(bismillahPrefix.length).trim() || arAyah.text.trim();
        }

        return {
          id: `${surahNumber}-${arAyah.numberInSurah}`,
          surahNumber,
          ayahNumber: arAyah.numberInSurah,
          textArabic: cleanArabic,
          textUzbek: uzbekEdition?.ayahs?.[idx]?.text?.trim() || localMatch?.textUzbek || '',
          transliteration:
            translitEdition?.ayahs?.[idx]?.text?.trim() || localMatch?.transliteration || '',
          juzNumber: arAyah.juz || localMatch?.juzNumber || 1,
          pageNumber: arAyah.page || localMatch?.pageNumber || 1,
          startMs: localMatch?.startMs ?? null,
          endMs: localMatch?.endMs ?? null,
          timestampStatus: localMatch?.timestampStatus ?? 'missing',
          isSajdah: Boolean(arAyah.sajda),
          textSource: "AlQuran.cloud · Usmoniy xat & O'zbekcha tarjima (uz.sodik)",
        };
      });

      const sourceLabel = "AlQuran.cloud · Usmoniy xat & O'zbekcha tarjima (uz.sodik)";
      surahTextCache.set(surahNumber, {
        ayahs,
        source: sourceLabel,
        fetchedAt: Date.now(),
      });

      res.json({
        ok: true,
        surahNumber,
        verified: true,
        source: sourceLabel,
        ayahs,
      });
      return;
    } catch (err: any) {
      // Honest fallback to bundled verified surahs (1, 103, 108, 112, 113, 114)
      if (VERIFIED_SURAHS_AYAHS[surahNumber]) {
        res.json({
          ok: true,
          surahNumber,
          verified: true,
          source: 'Mahalliy tasdiqlangan Usmoniy nusxa (oflayn zaxira)',
          ayahs: VERIFIED_SURAHS_AYAHS[surahNumber],
        });
        return;
      }

      res.status(503).json({
        ok: false,
        offline: true,
        surahNumber,
        error:
          "Tashqi Qur'on matn manbasiga vaqtincha ulanib bo'lmadi. Internet aloqasini tekshiring yoki qayta urining.",
      });
    }
  });

  // =========================================================================
  // 2. QARI PROFILES
  // =========================================================================
  router.get('/cms/qaris', async (_req: Request, res: Response) => {
    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      try {
        const snap = await dbAdmin.collection('qaris').get();
        if (!snap.empty) {
          const list = snap.docs.map((d) => d.data() as QariProfile);
          res.json({ ok: true, persistenceMode: 'firestore', qaris: list });
          return;
        }
      } catch {
        // fallback below
      }
    }
    const local = readLocalCmsState();
    res.json({
      ok: true,
      persistenceMode: deps.sessionManager.getBackend().mode,
      qaris: local.qaris,
    });
  });

  router.post('/cms/qaris', requireVerifiedAdmin, async (req: Request, res: Response) => {
    const id = String(req.body?.id || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    const name = String(req.body?.name || '').trim();
    const riwayah = String(req.body?.riwayah || 'Hafs an Osim').trim();
    const country = String(req.body?.country || "O'zbekiston").trim();
    const bio = String(req.body?.bio || '').trim();
    const isPrimary = Boolean(req.body?.isPrimary);

    if (!id || !name || name.length < 2) {
      res.status(400).json({ ok: false, error: "Qori ID va to'liq ismi kiritilishi shart." });
      return;
    }

    const record: QariProfile = {
      id,
      name: name.slice(0, 120),
      riwayah: riwayah.slice(0, 80),
      country: country.slice(0, 80),
      bio: bio.slice(0, 600),
      isPrimary,
      updatedAt: new Date().toISOString(),
    };

    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      await dbAdmin.collection('qaris').doc(id).set(record, { merge: true });
      res.json({ ok: true, persistenceMode: 'firestore', qari: record });
      return;
    }

    if (deps.trustedProxy.isCloudRun) {
      res.status(503).json({
        ok: false,
        error:
          "Firestore Admin ruxsati (roles/datastore.user) yoqilmaganligi sababli bulutga saqlab bo'lmadi.",
      });
      return;
    }

    const state = readLocalCmsState();
    const idx = state.qaris.findIndex((q) => q.id === id);
    if (idx !== -1) state.qaris[idx] = record;
    else state.qaris.push(record);
    writeLocalCmsState(state);
    res.json({ ok: true, persistenceMode: 'local-dev-file', qari: record });
  });

  // =========================================================================
  // 3. PRAYER TIMES ADMIN OVERRIDES (PROTECTED FROM AUTOMATIC OVERWRITE)
  // =========================================================================
  router.get('/cms/prayer-overrides', async (_req: Request, res: Response) => {
    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      try {
        const snap = await dbAdmin.collection('prayer_times_overrides').get();
        const overrides: Record<string, PrayerTimeOverride> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as PrayerTimeOverride;
          if (data?.cityId) overrides[data.cityId] = data;
        });
        res.json({ ok: true, persistenceMode: 'firestore', overrides });
        return;
      } catch {
        // fallback below
      }
    }
    const state = readLocalCmsState();
    res.json({
      ok: true,
      persistenceMode: deps.sessionManager.getBackend().mode,
      overrides: state.prayerOverrides,
    });
  });

  router.put(
    '/cms/prayer-overrides/:cityId',
    requireVerifiedAdmin,
    async (req: Request, res: Response) => {
      const cityId = String(req.params.cityId || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
      const cityName = String(req.body?.cityName || '').trim();
      const note = String(req.body?.note || '').trim().slice(0, 300);
      const sourceLabel = String(
        req.body?.sourceLabel || "Administrator tomonidan tasdiqlangan rasmiy taqvim"
      )
        .trim()
        .slice(0, 140);
      const dateKey =
        typeof req.body?.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateKey)
          ? req.body.dateKey
          : '';
      const times = req.body?.times;

      if (
        !cityId ||
        !cityName ||
        !times ||
        !TIME_HHMM_REGEX.test(String(times.fajr || '')) ||
        !TIME_HHMM_REGEX.test(String(times.sunrise || '')) ||
        !TIME_HHMM_REGEX.test(String(times.dhuhr || '')) ||
        !TIME_HHMM_REGEX.test(String(times.asr || '')) ||
        !TIME_HHMM_REGEX.test(String(times.maghrib || '')) ||
        !TIME_HHMM_REGEX.test(String(times.isha || ''))
      ) {
        res.status(400).json({
          ok: false,
          error:
            "Barcha namoz vaqtlari HH:MM formatida (masalan 05:15) va shahar nomi aniq kiritilishi shart.",
        });
        return;
      }

      const actor = (req as any).adminActor;
      const override: PrayerTimeOverride = {
        cityId,
        cityName: cityName.slice(0, 100),
        dateKey: dateKey || undefined,
        times: {
          fajr: times.fajr,
          sunrise: times.sunrise,
          dhuhr: times.dhuhr,
          asr: times.asr,
          maghrib: times.maghrib,
          isha: times.isha,
        },
        note,
        sourceLabel,
        protectedByAdmin: true,
        updatedAt: new Date().toISOString(),
        updatedBy: actor?.email || actor?.uid || 'admin',
      };

      const dbAdmin = getFirestoreIfWritable();
      if (dbAdmin) {
        await dbAdmin.collection('prayer_times_overrides').doc(cityId).set(override);
        res.json({ ok: true, persistenceMode: 'firestore', override });
        return;
      }

      if (deps.trustedProxy.isCloudRun) {
        res.status(503).json({
          ok: false,
          error:
            "Firestore Admin ruxsati (roles/datastore.user) yoqilmagan. Namoz vaqtini bulutga saqlash uchun IAM ruxsatini ulang.",
        });
        return;
      }

      const state = readLocalCmsState();
      state.prayerOverrides[cityId] = override;
      writeLocalCmsState(state);
      res.json({ ok: true, persistenceMode: 'local-dev-file', override });
    }
  );

  router.delete(
    '/cms/prayer-overrides/:cityId',
    requireVerifiedAdmin,
    async (req: Request, res: Response) => {
      const cityId = String(req.params.cityId || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
      const dbAdmin = getFirestoreIfWritable();
      if (dbAdmin) {
        await dbAdmin.collection('prayer_times_overrides').doc(cityId).delete();
        res.json({ ok: true, persistenceMode: 'firestore' });
        return;
      }

      if (deps.trustedProxy.isCloudRun) {
        res.status(503).json({
          ok: false,
          error: 'Firestore Admin ruxsati mavjud emas.',
        });
        return;
      }

      const state = readLocalCmsState();
      delete state.prayerOverrides[cityId];
      writeLocalCmsState(state);
      res.json({ ok: true, persistenceMode: 'local-dev-file' });
    }
  );

  // =========================================================================
  // 4. EDUCATION & TAJWID CMS CONTENT
  // =========================================================================
  router.get('/cms/education', async (_req: Request, res: Response) => {
    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      try {
        const snap = await dbAdmin.collection('education_content').get();
        if (!snap.empty) {
          const lessons = snap.docs.map((d) => d.data() as EducationLesson);
          res.json({ ok: true, persistenceMode: 'firestore', lessons });
          return;
        }
      } catch {
        // fallback below
      }
    }
    const state = readLocalCmsState();
    res.json({
      ok: true,
      persistenceMode: deps.sessionManager.getBackend().mode,
      lessons: state.education,
    });
  });

  router.put('/cms/education/:id', requireVerifiedAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    const title = String(req.body?.title || '').trim();
    const arabicTitle = String(req.body?.arabicTitle || '').trim();
    const summary = String(req.body?.summary || '').trim();
    const exampleArabic = String(req.body?.exampleArabic || '').trim();
    const exampleNote = String(req.body?.exampleNote || '').trim();
    const letters = String(req.body?.letters || '').trim();
    const category =
      req.body?.category === 'hifz' || req.body?.category === 'makharij'
        ? req.body.category
        : 'tajwid';
    const isPublished = req.body?.isPublished !== false;

    if (!id || !title || !summary) {
      res.status(400).json({ ok: false, error: "Dars ID, nomi va tushuntirish matni kiritilishi shart." });
      return;
    }

    const lesson: EducationLesson = {
      id,
      category,
      title: title.slice(0, 140),
      arabicTitle: arabicTitle.slice(0, 120),
      letters: letters.slice(0, 120),
      summary: summary.slice(0, 1000),
      exampleArabic: exampleArabic.slice(0, 200),
      exampleNote: exampleNote.slice(0, 300),
      isPublished,
      updatedAt: new Date().toISOString(),
    };

    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      await dbAdmin.collection('education_content').doc(id).set(lesson, { merge: true });
      res.json({ ok: true, persistenceMode: 'firestore', lesson });
      return;
    }

    if (deps.trustedProxy.isCloudRun) {
      res.status(503).json({
        ok: false,
        error: "Firestore Admin ruxsati (roles/datastore.user) yoqilmagan.",
      });
      return;
    }

    const state = readLocalCmsState();
    const idx = state.education.findIndex((l) => l.id === id);
    if (idx !== -1) state.education[idx] = lesson;
    else state.education.push(lesson);
    writeLocalCmsState(state);
    res.json({ ok: true, persistenceMode: 'local-dev-file', lesson });
  });

  router.delete('/cms/education/:id', requireVerifiedAdmin, async (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    const dbAdmin = getFirestoreIfWritable();
    if (dbAdmin) {
      await dbAdmin.collection('education_content').doc(id).delete();
      res.json({ ok: true, persistenceMode: 'firestore' });
      return;
    }

    if (deps.trustedProxy.isCloudRun) {
      res.status(503).json({ ok: false, error: 'Firestore Admin ruxsati mavjud emas.' });
      return;
    }

    const state = readLocalCmsState();
    state.education = state.education.filter((l) => l.id !== id);
    writeLocalCmsState(state);
    res.json({ ok: true, persistenceMode: 'local-dev-file' });
  });

  // =========================================================================
  // 5. ADMIN ANALYTICS & SYSTEM OVERVIEW (REAL COUNTS ONLY)
  // =========================================================================
  router.get('/cms/analytics', requireVerifiedAdmin, async (_req: Request, res: Response) => {
    const dbAdmin = getFirestoreIfWritable();
    const mode = deps.sessionManager.getBackend().mode;
    if (!dbAdmin) {
      const local = readLocalCmsState();
      res.json({
        ok: true,
        persistenceMode: mode,
        metrics: {
          registeredUsersCount: null,
          firestoreSurahsDocs: null,
          prayerOverridesCount: Object.keys(local.prayerOverrides).length,
          educationLessonsCount: local.education.length,
          qarisCount: local.qaris.length,
          note:
            "Firestore Admin SDK ulanmaganligi sababli foydalanuvchilar soni ko'rsatilmaydi (soxta raqam kiritilmaydi).",
        },
      });
      return;
    }

    try {
      const [usersSnap, surahsSnap, overridesSnap, eduSnap, qarisSnap] = await Promise.all([
        dbAdmin.collection('users').count().get(),
        dbAdmin.collection('surahs').count().get(),
        dbAdmin.collection('prayer_times_overrides').count().get(),
        dbAdmin.collection('education_content').count().get(),
        dbAdmin.collection('qaris').count().get(),
      ]);

      res.json({
        ok: true,
        persistenceMode: 'firestore',
        metrics: {
          registeredUsersCount: usersSnap.data().count,
          firestoreSurahsDocs: surahsSnap.data().count,
          prayerOverridesCount: overridesSnap.data().count,
          educationLessonsCount: eduSnap.data().count,
          qarisCount: qarisSnap.data().count,
        },
      });
    } catch (err: any) {
      deps.sessionManager.recordPersistenceError(
        'read',
        'analytics',
        err?.message || 'Analytics query failed'
      );
      res.status(500).json({
        ok: false,
        error: `Statistikani olishda xatolik: ${err?.message || 'unknown'}`,
      });
    }
  });

  // =========================================================================
  // 6. ADMIN-ONLY SERVER BACKUP, AUDIO-STORAGE AUDIT & SNAPSHOT-FIRST RESTORE
  // =========================================================================
  const collectFullExportPayload = async () => {
    const dbAdmin = getFirestoreIfWritable();
    const mode = deps.sessionManager.getBackend().mode;
    const audioIntegrityIssues: Array<{ surahId: string; issue: string }> = [];

    const inspectSurahAudio = (id: string, data: any) => {
      const hasUrl = Boolean(data?.audioUrl);
      const hasPath = Boolean(data?.audioStoragePath);
      if (hasUrl && !hasPath) {
        audioIntegrityIssues.push({
          surahId: id,
          issue: "audioUrl mavjud, ammo audioStoragePath yo'q (Storage sinxronligini tekshiring).",
        });
      }
      if (!hasUrl && hasPath) {
        audioIntegrityIssues.push({
          surahId: id,
          issue: "audioStoragePath ko'rsatilgan, ammo download audioUrl bo'sh.",
        });
      }
      if (hasUrl && (!data?.audioDurationSeconds || data.audioDurationSeconds <= 0)) {
        audioIntegrityIssues.push({
          surahId: id,
          issue: 'Audio davomiyligi (audioDurationSeconds) qayd etilmagan.',
        });
      }
    };

    if (dbAdmin) {
      const [surahsSnap, qarisSnap, overridesSnap, eduSnap, logsSnap] = await Promise.all([
        dbAdmin.collection('surahs').get(),
        dbAdmin.collection('qaris').get(),
        dbAdmin.collection('prayer_times_overrides').get(),
        dbAdmin.collection('education_content').get(),
        dbAdmin.collection('admin_logs').orderBy('timestamp', 'desc').limit(200).get().catch(() => null),
      ]);

      const surahs: Record<string, any> = {};
      const ayahsBySurah: Record<string, Record<string, any>> = {};
      for (const docSnap of surahsSnap.docs) {
        const data = docSnap.data();
        surahs[docSnap.id] = data;
        inspectSurahAudio(docSnap.id, data);
        const ayahSnap = await docSnap.ref.collection('ayahs').get();
        if (!ayahSnap.empty) {
          ayahsBySurah[docSnap.id] = {};
          ayahSnap.docs.forEach((a) => {
            ayahsBySurah[docSnap.id][a.id] = a.data();
          });
        }
      }

      const qaris: Record<string, any> = {};
      qarisSnap.docs.forEach((d) => {
        qaris[d.id] = d.data();
      });

      const prayer_times_overrides: Record<string, any> = {};
      overridesSnap.docs.forEach((d) => {
        prayer_times_overrides[d.id] = d.data();
      });

      const education_content: Record<string, any> = {};
      eduSnap.docs.forEach((d) => {
        education_content[d.id] = d.data();
      });

      const admin_logs: Record<string, any> = {};
      logsSnap?.docs.forEach((d) => {
        admin_logs[d.id] = d.data();
      });

      const counts = {
        surahs: Object.keys(surahs).length,
        ayahSubcollections: Object.keys(ayahsBySurah).length,
        qaris: Object.keys(qaris).length,
        prayer_times_overrides: Object.keys(prayer_times_overrides).length,
        education_content: Object.keys(education_content).length,
        admin_logs: Object.keys(admin_logs).length,
      };

      return {
        mode,
        counts,
        audioIntegrityIssues,
        collections: {
          surahs,
          ayahsBySurah,
          qaris,
          prayer_times_overrides,
          education_content,
          admin_logs,
        },
      };
    }

    const local = readLocalCmsState();
    const qaris: Record<string, any> = {};
    local.qaris.forEach((q) => {
      qaris[q.id] = q;
    });
    const education_content: Record<string, any> = {};
    local.education.forEach((l) => {
      education_content[l.id] = l;
    });
    const counts = {
      surahs: 0,
      ayahSubcollections: 0,
      qaris: Object.keys(qaris).length,
      prayer_times_overrides: Object.keys(local.prayerOverrides).length,
      education_content: Object.keys(education_content).length,
      admin_logs: 0,
    };

    return {
      mode,
      counts,
      audioIntegrityIssues,
      collections: {
        surahs: {},
        ayahsBySurah: {},
        qaris,
        prayer_times_overrides: local.prayerOverrides,
        education_content,
        admin_logs: {},
      },
    };
  };

  router.get('/cms/backup', requireVerifiedAdmin, async (req: Request, res: Response) => {
    try {
      const actor = (req as any).adminActor;
      const actorLabel = actor?.username || actor?.email || actor?.uid || 'admin';
      const exported = await collectFullExportPayload();
      const exportedAt = new Date().toISOString();

      await deps.sessionManager.getBackend().saveBackupMetadata({
        lastBackupAt: exportedAt,
        lastBackupBy: actorLabel,
        persistenceMode: exported.mode,
        collectionsSummary: exported.counts,
        audioIntegrityWarnings: exported.audioIntegrityIssues.length,
      });

      const dbAdmin = getFirestoreIfWritable();
      if (dbAdmin) {
        await dbAdmin
          .collection('admin_logs')
          .add({
            action: 'BACKUP_EXPORT',
            details: `Server zaxirasi olindi: ${JSON.stringify(exported.counts)}`,
            actor: actorLabel,
            timestamp: Date.now(),
          })
          .catch(() => {});
      }

      res.status(200).json({
        ok: true,
        schemaVersion: '2.0',
        exportedAt,
        exportedBy: actorLabel,
        persistenceMode: exported.mode,
        counts: exported.counts,
        audioIntegrity: {
          checked: true,
          warningsCount: exported.audioIntegrityIssues.length,
          issues: exported.audioIntegrityIssues,
        },
        collections: exported.collections,
      });
    } catch (err: any) {
      deps.sessionManager.recordPersistenceError(
        'backup',
        'system/backup',
        err?.message || 'Backup export failed'
      );
      res.status(500).json({
        ok: false,
        error: `Zaxira nusxasini yaratishda xatolik: ${err?.message || 'unknown'}`,
      });
    }
  });

  router.get('/cms/snapshots', requireVerifiedAdmin, async (_req: Request, res: Response) => {
    try {
      const snapshots = await deps.sessionManager.getBackend().listSnapshots();
      res.status(200).json({ ok: true, snapshots });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: `Snapshot ro'yxatini olishda xatolik: ${err?.message || 'unknown'}`,
      });
    }
  });

  router.post('/cms/restore', requireVerifiedAdmin, async (req: Request, res: Response) => {
    const confirmRestore = req.body?.confirmRestore === true;
    const backup = req.body?.backup;

    if (!confirmRestore) {
      res.status(400).json({
        ok: false,
        error: "Tiklash (restore) amali uchun aniq tasdiqlash (confirmRestore: true) talab qilinadi.",
      });
      return;
    }

    if (!backup || typeof backup !== 'object' || !backup.collections || typeof backup.collections !== 'object') {
      res.status(400).json({
        ok: false,
        error: "Yaroqsiz zaxira fayli formati: 'collections' bo'limi topilmadi.",
      });
      return;
    }

    const actor = (req as any).adminActor;
    const actorLabel = actor?.username || actor?.email || actor?.uid || 'admin';
    const backend = deps.sessionManager.getBackend();
    const dbAdmin = getFirestoreIfWritable();

    if (!dbAdmin && deps.trustedProxy.isCloudRun) {
      res.status(503).json({
        ok: false,
        error:
          "Firestore Admin ulanmagan (roles/datastore.user yetishmaydi). Bulut bazasiga restore amali xavfsizlik sababli bloklandi.",
      });
      return;
    }

    // STEP 1: Mandatory Pre-Restore Snapshot BEFORE touching any live document!
    const snapshotId = `pre_restore_${Date.now()}`;
    try {
      const currentState = await collectFullExportPayload();
      await backend.saveSnapshot(snapshotId, currentState.collections, {
        id: snapshotId,
        createdAt: new Date().toISOString(),
        createdBy: actorLabel,
        reason: 'pre_restore_automatic_snapshot',
        counts: currentState.counts,
      });
    } catch (snapErr: any) {
      deps.sessionManager.recordPersistenceError(
        'snapshot',
        `system_snapshots/${snapshotId}`,
        snapErr?.message || 'Pre-restore snapshot failed'
      );
      res.status(500).json({
        ok: false,
        error:
          "Restore bekor qilindi: mavjud ma'lumotlarning pre-restore snapshot'i saqlanmadi, hech qanday ma'lumot o'zgartirilmadi.",
      });
      return;
    }

    // STEP 2: Apply validated restore preserving exact document IDs
    const {
      surahs = {},
      ayahsBySurah = {},
      qaris = {},
      prayer_times_overrides = {},
      education_content = {},
    } = backup.collections;

    const restoredCounts = {
      surahs: 0,
      ayahs: 0,
      qaris: 0,
      prayer_times_overrides: 0,
      education_content: 0,
    };

    try {
      if (dbAdmin) {
        const writeEntries = async (colName: string, records: Record<string, any>) => {
          let count = 0;
          const entries = Object.entries(records || {});
          for (const [docId, docData] of entries) {
            if (!docId || typeof docData !== 'object' || !docData) continue;
            await dbAdmin.collection(colName).doc(docId).set(docData, { merge: true });
            count += 1;
          }
          return count;
        };

        restoredCounts.surahs = await writeEntries('surahs', surahs);
        for (const [surahId, ayahsMap] of Object.entries(ayahsBySurah || {})) {
          if (!surahId || typeof ayahsMap !== 'object' || !ayahsMap) continue;
          for (const [ayahId, ayahData] of Object.entries(ayahsMap as Record<string, any>)) {
            if (!ayahId || typeof ayahData !== 'object' || !ayahData) continue;
            await dbAdmin
              .collection('surahs')
              .doc(surahId)
              .collection('ayahs')
              .doc(ayahId)
              .set(ayahData, { merge: true });
            restoredCounts.ayahs += 1;
          }
        }
        restoredCounts.qaris = await writeEntries('qaris', qaris);
        restoredCounts.prayer_times_overrides = await writeEntries(
          'prayer_times_overrides',
          prayer_times_overrides
        );
        restoredCounts.education_content = await writeEntries('education_content', education_content);

        await dbAdmin
          .collection('admin_logs')
          .add({
            action: 'BACKUP_RESTORE',
            details: `Snapshot (${snapshotId}) yaratilib restore bajarildi: ${JSON.stringify(restoredCounts)}`,
            actor: actorLabel,
            timestamp: Date.now(),
          })
          .catch(() => {});
      } else {
        const local = readLocalCmsState();
        const qariList = Object.values(qaris || {}).filter((q: any) => q && q.id);
        if (qariList.length > 0) {
          local.qaris = qariList as QariProfile[];
          restoredCounts.qaris = qariList.length;
        }
        if (prayer_times_overrides && typeof prayer_times_overrides === 'object') {
          local.prayerOverrides = {
            ...local.prayerOverrides,
            ...(prayer_times_overrides as Record<string, PrayerTimeOverride>),
          };
          restoredCounts.prayer_times_overrides = Object.keys(prayer_times_overrides).length;
        }
        const eduList = Object.values(education_content || {}).filter((l: any) => l && l.id);
        if (eduList.length > 0) {
          local.education = eduList as EducationLesson[];
          restoredCounts.education_content = eduList.length;
        }
        writeLocalCmsState(local);
      }

      res.status(200).json({
        ok: true,
        snapshotId,
        persistenceMode: backend.mode,
        restoredCounts,
        message: `Pre-restore snapshot (${snapshotId}) saqlandi va zaxira muvaffaqiyatli tiklandi.`,
      });
    } catch (err: any) {
      deps.sessionManager.recordPersistenceError(
        'restore',
        'system/restore',
        err?.message || 'Restore failed'
      );
      res.status(500).json({
        ok: false,
        snapshotId,
        error: `Tiklash jarayonida xatolik yuz berdi (pre-restore snapshot: ${snapshotId}): ${err?.message || 'unknown'}`,
      });
    }
  });

  return router;
}
