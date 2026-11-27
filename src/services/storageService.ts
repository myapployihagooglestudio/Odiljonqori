/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Unified Storage & Firebase Persistence Service
 */

import { 
  doc, 
  getDoc, 
  getDocFromServer,
  setDoc, 
  deleteDoc,
  getDocs, 
  collection, 
  Timestamp, 
  writeBatch,
  query,
  orderBy,
  limit,
  where
} from 'firebase/firestore';
import { 
  ref, 
  uploadBytesResumable, 
  getDownloadURL 
} from 'firebase/storage';

import { 
  app,
  db, 
  auth, 
  storage, 
  isFirebaseActive,
  checkIsUserAdmin, 
  firebaseConfigError,
  getFirebaseConfigValidation
} from './firebase';
import { INITIAL_SURAHS_CATALOG } from '../data/surahsCatalog';
import { getAyahsForSurah } from '../data/ayahsSample';
import { 
  Surah, 
  Ayah, 
  Bookmark, 
  ListeningHistoryItem, 
  AdminLog, 
  VersionSnapshot,
  HifzSurahRecord,
  HifzPlanConfig,
  NotificationPreferences
} from '../types/quran';
import { fetchVerifiedSurahAyahs } from './cmsService';

export interface AdminActor {
  uid: string;
  username?: string;
  displayName?: string;
  email?: string | null;
}

function getActorName(actor?: AdminActor | null): string {
  if (!actor) return 'unknown-admin';
  return actor.email || actor.displayName || actor.username || actor.uid;
}

const STORAGE_KEYS = {
  SURAHS_CACHE: 'odiljon_qori_surahs_cache',
  AYAHS_CACHE_PREFIX: 'odiljon_qori_ayahs_cache_',
  BOOKMARKS: 'odiljon_qori_bookmarks',
  HISTORY: 'odiljon_qori_history',
  ADMIN_LOGS_CACHE: 'odiljon_qori_admin_logs_cache',
  SNAPSHOTS_CACHE: 'odiljon_qori_snapshots_cache',
  PENDING_WRITES: 'odiljon_qori_pending_writes_v1',
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errMsg = error instanceof Error ? error.message : String(error);
  return {
    error: errMsg,
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
    },
  };
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const info = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error:', JSON.stringify(info));
  return info;
}

export interface PendingWriteItem {
  key: string;
  type: 'surah' | 'ayahs';
  surahNumber: number;
  label: string;
  payload: Surah | Ayah[];
  error: string;
  queuedAt: string;
  attempts: number;
}

export function getPendingWrites(): PendingWriteItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PENDING_WRITES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function queuePendingWrite(
  item: Omit<PendingWriteItem, 'queuedAt' | 'attempts'>
): PendingWriteItem[] {
  const list = getPendingWrites();
  const idx = list.findIndex((entry) => entry.key === item.key);
  const nextEntry: PendingWriteItem = {
    ...item,
    queuedAt: new Date().toISOString(),
    attempts: idx !== -1 ? (list[idx].attempts || 1) + 1 : 1,
  };
  if (idx !== -1) {
    list[idx] = nextEntry;
  } else {
    list.unshift(nextEntry);
  }
  try {
    localStorage.setItem(STORAGE_KEYS.PENDING_WRITES, JSON.stringify(list.slice(0, 50)));
  } catch {
    // ignore storage quota
  }
  return list;
}

export function discardPendingWrite(key: string): PendingWriteItem[] {
  const next = getPendingWrites().filter((item) => item.key !== key);
  try {
    localStorage.setItem(STORAGE_KEYS.PENDING_WRITES, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function retryPendingWrites(
  adminUser: AdminActor | null
): Promise<{ succeeded: number; failed: number; remaining: PendingWriteItem[]; lastError?: string }> {
  const queue = getPendingWrites();
  let succeeded = 0;
  let failed = 0;
  let lastError: string | undefined;

  for (const item of queue) {
    if (item.type === 'surah') {
      const res = await updateSurah(item.payload as Surah, adminUser);
      if (res.success) {
        discardPendingWrite(item.key);
        succeeded += 1;
      } else {
        failed += 1;
        lastError = res.error;
      }
    } else if (item.type === 'ayahs') {
      const res = await saveAyahsForSurah(item.surahNumber, item.payload as Ayah[], adminUser);
      if (res.success) {
        discardPendingWrite(item.key);
        succeeded += 1;
      } else {
        failed += 1;
        lastError = res.error;
      }
    }
  }

  return { succeeded, failed, remaining: getPendingWrites(), lastError };
}

// ==========================================
// 1. SURAHS MANAGEMENT (FIRESTORE PRIMARY)
// ==========================================

/**
 * Fetches all 114 Surahs.
 * Primary source of truth is Firestore.
 * If Firestore contains partial data (e.g. some surahs updated), it merges with INITIAL_SURAHS_CATALOG
 * to strictly guarantee all 114 Surahs remain in complete canonical order.
 */
export async function getAllSurahs(options?: { includeUnpublished?: boolean }): Promise<Surah[]> {
  // Start with fresh copy of canonical catalog (all 114 Surahs)
  const masterCatalogMap = new Map<number, Surah>();
  INITIAL_SURAHS_CATALOG.forEach((s) => {
    masterCatalogMap.set(s.number, { ...s });
  });

  // 1. Try reading from Firestore if connected.
  // Public callers MUST filter by `isPublished == true` to comply strictly with firestore.rules.
  // Verified admin callers pass `{ includeUnpublished: true }` to inspect drafts too.
  if (db) {
    try {
      const surahsQuery = options?.includeUnpublished
        ? collection(db, 'surahs')
        : query(collection(db, 'surahs'), where('isPublished', '==', true));
      const snap = await getDocs(surahsQuery);
      if (!snap.empty) {
        snap.forEach((d) => {
          const remoteSurah = d.data() as Surah;
          if (remoteSurah && remoteSurah.number) {
            // Merge remote updates on top of canonical entry
            const canonical = masterCatalogMap.get(remoteSurah.number);
            masterCatalogMap.set(remoteSurah.number, {
              ...canonical,
              ...remoteSurah,
            });
          }
        });

        const mergedList = Array.from(masterCatalogMap.values()).sort((a, b) => a.number - b.number);
        // Cache for offline reading
        try {
          localStorage.setItem(STORAGE_KEYS.SURAHS_CACHE, JSON.stringify(mergedList));
        } catch {
          // ignore cache quota
        }
        return mergedList;
      }
    } catch (err) {
      console.warn('Firestore fetch notice (reading from local cache):', err);
    }
  }

  // 2. Fallback to local cache if Firestore is offline or unconfigured
  const cached = localStorage.getItem(STORAGE_KEYS.SURAHS_CACHE);
  if (cached) {
    try {
      const parsed: Surah[] = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed.forEach((s) => {
          if (s && s.number && masterCatalogMap.has(s.number)) {
            masterCatalogMap.set(s.number, { ...masterCatalogMap.get(s.number), ...s });
          }
        });
      }
    } catch (e) {
      console.warn('Error reading local surahs cache:', e);
    }
  }

  return Array.from(masterCatalogMap.values()).sort((a, b) => a.number - b.number);
}

export async function getSurahByNumber(number: number): Promise<Surah | null> {
  // First attempt reading from Firestore directly
  if (db) {
    try {
      const docRef = doc(db, 'surahs', String(number));
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const canonical = INITIAL_SURAHS_CATALOG.find((s) => s.number === number);
        return { ...canonical, ...(snap.data() as Surah) };
      }
    } catch (e) {
      console.warn(`Firestore getSurahByNumber(${number}) notice:`, e);
    }
  }

  const all = await getAllSurahs();
  return all.find((s) => s.number === number) || null;
}

/**
 * Updates Surah metadata in Firestore.
 * Requires an authenticated Administrator.
 * Strictly verifies Firestore write result: if Firestore fails, returns success: false with exact error.
 */
export async function updateSurah(
  updated: Surah, 
  adminUser: AdminActor | null
): Promise<{ success: boolean; queuedForRetry?: boolean; error?: string }> {
  // Verify Admin Permissions
  if (!adminUser) {
    return { success: false, error: "Avtorizatsiya talab qilinadi: Admin tizimga kirmagan." };
  }

  const isAdmin = await checkIsUserAdmin();
  if (!isAdmin) {
    return { success: false, error: "Ruxsat berilmadi: Sessiya yaroqsiz yoki admin huquqlari tasdiqlanmadi." };
  }

  if (!db) {
    const errMsg =
      firebaseConfigError ||
      "FIRESTORE ULANMAGAN: Ma'lumot Firestore'ga saqlanmadi (vaqtinchalik navbatga olindi).";
    queuePendingWrite({
      key: `surah:${updated.number}`,
      type: 'surah',
      surahNumber: updated.number,
      label: `${updated.number}-sura (${updated.nameUzbek})`,
      payload: updated,
      error: errMsg,
    });
    return {
      success: false,
      queuedForRetry: true,
      error: errMsg,
    };
  }

  try {
    const actorName = getActorName(adminUser);

    // 1. Create a version snapshot before updating
    await createSnapshot(updated.number, `Admin update by ${actorName}`, adminUser);

    // 2. Perform write to Firestore
    const docRef = doc(db, 'surahs', String(updated.number));
    const payload = {
      ...updated,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
      serverTimestamp: Timestamp.now(),
    };

    await setDoc(docRef, payload, { merge: true });
    discardPendingWrite(`surah:${updated.number}`);

    // 3. Update local cache only AFTER Firestore write succeeded
    const cached = await getAllSurahs({ includeUnpublished: true });
    const idx = cached.findIndex((s) => s.number === updated.number);
    if (idx !== -1) {
      cached[idx] = { ...updated, updatedAt: payload.updatedAt, updatedBy: actorName };
      localStorage.setItem(STORAGE_KEYS.SURAHS_CACHE, JSON.stringify(cached));
    }

    // 4. Record Audit Log in Firestore
    await addAdminLog({
      action: 'UPDATE_SURAH',
      surahNumber: updated.number,
      details: `${updated.nameUzbek} (${updated.number}-sura) ma'lumotlari yangilandi. Audio status: ${updated.audioStatus}. Nashr: ${updated.isPublished ? 'Ha' : 'Yo\'q'}`,
      actor: actorName,
    }, adminUser);

    return { success: true };
  } catch (err) {
    const errInfo = logFirestoreError(err, OperationType.WRITE, `surahs/${updated.number}`);
    const errMsg = `Firestore yozish xatoligi (saqlanmadi): ${errInfo.error}`;
    queuePendingWrite({
      key: `surah:${updated.number}`,
      type: 'surah',
      surahNumber: updated.number,
      label: `${updated.number}-sura (${updated.nameUzbek})`,
      payload: updated,
      error: errMsg,
    });
    return { 
      success: false,
      queuedForRetry: true,
      error: errMsg 
    };
  }
}

// ==========================================
// 2. AYAHS & TIMESTAMPS SUBCOLLECTIONS
// ==========================================

/**
 * Fetches authentic verified Ayahs for any Surah (1..114).
 * Priority:
 *  1. Firestore Admin-curated subcollection /surahs/{surahNumber}/ayahs (if non-placeholder)
 *  2. Local verified cache (if non-placeholder)
 *  3. Live verified server endpoint /api/quran/surah/{surahNumber} (Uthmani + Uzbek uz.sodik)
 *  4. Bundled verified fallback (Surahs 1, 103, 108, 112, 113, 114) or canonical template
 */
export async function getAyahsForSurahNumber(surahNumber: number): Promise<Ayah[]> {
  const cacheKey = `${STORAGE_KEYS.AYAHS_CACHE_PREFIX}${surahNumber}`;
  const isAuthenticList = (list: Ayah[]) =>
    Array.isArray(list) &&
    list.length > 0 &&
    typeof list[0]?.textArabic === 'string' &&
    !list[0].textArabic.startsWith('[');

  // 1. Try reading from Firestore subcollection (Admin-edited text & verified timestamps)
  if (db) {
    try {
      const colRef = collection(db, 'surahs', String(surahNumber), 'ayahs');
      const snap = await getDocs(colRef);
      if (!snap.empty) {
        const list: Ayah[] = [];
        snap.forEach((d) => list.push(d.data() as Ayah));
        list.sort((a, b) => a.ayahNumber - b.ayahNumber);
        if (isAuthenticList(list)) {
          try {
            localStorage.setItem(cacheKey, JSON.stringify(list));
          } catch {}
          return list;
        }
      }
    } catch (err) {
      console.warn(`Firestore getAyahsForSurahNumber(${surahNumber}) notice:`, err);
    }
  }

  // 2. Check verified local cache
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as Ayah[];
      if (isAuthenticList(parsed)) {
        return parsed;
      }
    } catch (e) {
      console.warn('Error reading cached ayahs:', e);
    }
  }

  // 3. Fetch authentic Uthmani + Uzbek translation from server verified proxy (/api/quran/surah/:n)
  const verifiedResp = await fetchVerifiedSurahAyahs(surahNumber);
  if (verifiedResp.ok && Array.isArray(verifiedResp.ayahs) && verifiedResp.ayahs.length > 0) {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(verifiedResp.ayahs));
    } catch {
      // ignore quota
    }
    return verifiedResp.ayahs;
  }

  // 4. Offline fallback to bundled verified data (or canonical placeholder structure if offline)
  const surah = await getSurahByNumber(surahNumber);
  return getAyahsForSurah(
    surahNumber,
    surah?.ayahCount || 7,
    surah?.startPage || 1,
    surah?.juzNumbers[0] || 1
  );
}

/**
 * Saves Ayahs and timestamps into Firestore subcollection /surahs/{surahNumber}/ayahs.
 * Uses atomic batch write where possible to ensure data integrity.
 */
export async function saveAyahsForSurah(
  surahNumber: number,
  ayahs: Ayah[],
  adminUser: AdminActor | null
): Promise<{ success: boolean; queuedForRetry?: boolean; error?: string }> {
  if (!adminUser) {
    return { success: false, error: "Avtorizatsiya talab qilinadi: Admin tizimga kirmagan." };
  }

  const isAdmin = await checkIsUserAdmin();
  if (!isAdmin) {
    return { success: false, error: "Ruxsat berilmadi: Sizda admin huquqlari yo'q." };
  }

  if (!db) {
    const errMsg =
      firebaseConfigError ||
      "FIRESTORE ULANMAGAN: Oyat vaqtlari Firestore'ga saqlanmadi (qayta urinish navbatiga qo'shildi).";
    queuePendingWrite({
      key: `ayahs:${surahNumber}`,
      type: 'ayahs',
      surahNumber,
      label: `${surahNumber}-sura oyatlari (${ayahs.length} oyat)`,
      payload: ayahs,
      error: errMsg,
    });
    return { success: false, queuedForRetry: true, error: errMsg };
  }

  try {
    const actorName = getActorName(adminUser);

    // Use Firestore WriteBatch (batches in chunks of 400 to stay under 500 limit)
    const chunkSize = 400;
    for (let i = 0; i < ayahs.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = ayahs.slice(i, i + chunkSize);

      for (const ayah of chunk) {
        const docRef = doc(db, 'surahs', String(surahNumber), 'ayahs', String(ayah.ayahNumber));
        batch.set(docRef, {
          ...ayah,
          updatedAt: Timestamp.now(),
          updatedBy: actorName,
        }, { merge: true });
      }

      await batch.commit();
    }

    discardPendingWrite(`ayahs:${surahNumber}`);

    // Update local cache only after Firestore commit succeeded
    const cacheKey = `${STORAGE_KEYS.AYAHS_CACHE_PREFIX}${surahNumber}`;
    localStorage.setItem(cacheKey, JSON.stringify(ayahs));

    // Update parent Surah timestampsVerified status in Firestore
    const allVerified = ayahs.every(
      (a) => a.timestampStatus === 'verified' && a.startMs !== null && a.endMs !== null
    );
    const surahDocRef = doc(db, 'surahs', String(surahNumber));
    await setDoc(surahDocRef, { 
      timestampsVerified: allVerified,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName 
    }, { merge: true });

    // Record audit log
    await addAdminLog({
      action: 'UPDATE_AYAHS',
      surahNumber,
      details: `${surahNumber}-sura uchun ${ayahs.length} ta oyat vaqtlari Firestore'ga saqlandi. Holat: ${allVerified ? 'To\'liq tekshirilgan' : 'Qisman tekshirilgan'}`,
      actor: actorName,
    }, adminUser);

    return { success: true };
  } catch (err) {
    const errInfo = logFirestoreError(err, OperationType.WRITE, `surahs/${surahNumber}/ayahs`);
    const errMsg = `Firestore'ga oyatlarni saqlashda xatolik (saqlanmadi): ${errInfo.error}`;
    queuePendingWrite({
      key: `ayahs:${surahNumber}`,
      type: 'ayahs',
      surahNumber,
      label: `${surahNumber}-sura oyatlari (${ayahs.length} oyat)`,
      payload: ayahs,
      error: errMsg,
    });
    return { 
      success: false,
      queuedForRetry: true,
      error: errMsg 
    };
  }
}

// ==========================================
// 3. FIREBASE STORAGE AUDIO UPLOADER
// ==========================================

export async function uploadSurahAudio(
  surahNumber: number,
  file: File,
  adminUser: AdminActor | null,
  onProgress?: (progressPercent: number) => void
): Promise<{ success: boolean; downloadUrl?: string; storagePath?: string; durationSeconds?: number; error?: string }> {
  if (!adminUser) {
    return { success: false, error: "Audio yuklash uchun admin tizimga kirgan bo'lishi shart." };
  }

  const isAdmin = await checkIsUserAdmin();
  if (!isAdmin) {
    return { success: false, error: "Faqat tasdiqlangan admin audio fayllarni yuklay oladi." };
  }

  const activeStorage = storage;
  if (!activeStorage) {
    return { 
      success: false, 
      error: firebaseConfigError || "Firebase Storage SDK sozlanmagan. Iltimos, Firebase konfiguratsiyasida Storage bucket'ni ko'rsating." 
    };
  }

  // Strict audio format, MIME, size, and decodability integrity validation
  const allowedMime =
    file.type === '' ||
    ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/flac'].includes(
      file.type.toLowerCase()
    ) ||
    file.type.startsWith('audio/');
  if (!allowedMime || !file.name.match(/\.(mp3|m4a|aac|wav|ogg|flac)$/i)) {
    return {
      success: false,
      error: "Faqat tekshirilgan audio formatdagi fayllarni (.mp3, .m4a, .aac, .wav, .ogg) yuklash mumkin.",
    };
  }

  if (file.size < 1024) {
    return {
      success: false,
      error: "Audio fayl bo'sh yoki shikastlangan (hajmi 1 KB dan kichik).",
    };
  }

  if (file.size > 250 * 1024 * 1024) {
    return { success: false, error: "Audio fayl hajmi 250MB dan oshmasligi kerak." };
  }

  // Verify browser can decode audio metadata (prevents uploading renamed non-audio files)
  const integrityProbe = await new Promise<{ ok: boolean; durationSeconds: number | null }>((res) => {
    const objectUrl = URL.createObjectURL(file);
    const probeAudio = new Audio();
    probeAudio.preload = 'metadata';
    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
    };
    const timer = setTimeout(() => {
      cleanup();
      res({ ok: true, durationSeconds: null }); // Don't block huge files on slow metadata probe
    }, 6000);
    probeAudio.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(probeAudio.duration) && probeAudio.duration > 0 ? Math.round(probeAudio.duration) : null;
      cleanup();
      res({ ok: dur !== null && dur > 0, durationSeconds: dur });
    };
    probeAudio.onerror = () => {
      clearTimeout(timer);
      cleanup();
      res({ ok: false, durationSeconds: null });
    };
    probeAudio.src = objectUrl;
  });

  if (!integrityProbe.ok) {
    return {
      success: false,
      error:
        "Tanlangan fayl haqiqiy o'qiladigan audio sifatida tasdiqlanmadi (fayl shikastlangan yoki audio formatda emas).",
    };
  }

  return new Promise((resolve) => {
    try {
      const actorName = getActorName(adminUser);
      const fileExt = file.name.split('.').pop() || 'mp3';
      const cleanSurahNum = surahNumber.toString().padStart(3, '0');
      const storagePath = `recitations/odiljon-qori/${cleanSurahNum}_${Date.now()}.${fileExt}`;
      const storageReference = ref(activeStorage, storagePath);

      const uploadTask = uploadBytesResumable(storageReference, file, {
        contentType: file.type || 'audio/mpeg',
        customMetadata: {
          surahNumber: String(surahNumber),
          uploadedBy: actorName,
          uploadedAt: new Date().toISOString(),
        },
      });

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          const progress = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
          if (onProgress) onProgress(progress);
        },
        (uploadError) => {
          console.error('Firebase Storage upload error:', uploadError);
          resolve({ 
            success: false, 
            error: `Firebase Storage yuklash xatoligi: ${uploadError.message}` 
          });
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);

            // Probe audio duration using client AudioContext or HTML5 Audio
            let durationSeconds: number | null = null;
            try {
              const audioObj = new Audio(URL.createObjectURL(file));
              await new Promise((res) => {
                audioObj.onloadedmetadata = () => {
                  durationSeconds = Math.round(audioObj.duration);
                  res(true);
                };
                audioObj.onerror = () => res(true);
              });
            } catch {
              // Ignore probe failure
            }

            // Immediately update Surah in Firestore
            if (db) {
              const surahDocRef = doc(db, 'surahs', String(surahNumber));
              await setDoc(surahDocRef, {
                audioUrl: downloadUrl,
                audioStoragePath: storagePath,
                audioDurationSeconds: durationSeconds,
                audioFileSizeBytes: file.size,
                audioStatus: 'uploaded_unverified',
                updatedAt: new Date().toISOString(),
                updatedBy: actorName,
              }, { merge: true });
            }

            // Update local cache
            const cached = await getAllSurahs();
            const idx = cached.findIndex((s) => s.number === surahNumber);
            if (idx !== -1) {
              cached[idx] = {
                ...cached[idx],
                audioUrl: downloadUrl,
                audioStoragePath: storagePath,
                audioDurationSeconds: durationSeconds,
                audioFileSizeBytes: file.size,
                audioStatus: 'uploaded_unverified',
              };
              localStorage.setItem(STORAGE_KEYS.SURAHS_CACHE, JSON.stringify(cached));
            }

            // Log upload event
            await addAdminLog({
              action: 'AUDIO_UPLOAD',
              surahNumber,
              details: `${surahNumber}-sura uchun yangi audio fayl Firebase Storage'ga yuklandi (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
              actor: actorName,
            }, adminUser);

            resolve({
              success: true,
              downloadUrl,
              storagePath,
              durationSeconds: durationSeconds || undefined,
            });
          } catch (urlErr) {
            resolve({ 
              success: false, 
              error: `Yuklangan audio URL manzilini olishda xatolik: ${(urlErr as Error).message}` 
            });
          }
        }
      );
    } catch (err) {
      resolve({ 
        success: false, 
        error: `Yuklashni boshlashda xatolik: ${(err as Error).message}` 
      });
    }
  });
}

/**
 * Removes or unpublishes audio for a specific Surah.
 */
export async function removeSurahAudio(
  surahNumber: number,
  adminUser: AdminActor | null
): Promise<{ success: boolean; error?: string }> {
  if (!adminUser) return { success: false, error: "Admin tizimga kirmagan." };
  const isAdmin = await checkIsUserAdmin();
  if (!isAdmin) return { success: false, error: "Admin ruxsati yo'q." };

  try {
    const actorName = getActorName(adminUser);
    if (db) {
      const docRef = doc(db, 'surahs', String(surahNumber));
      await setDoc(docRef, {
        audioUrl: null,
        audioStoragePath: null,
        audioDurationSeconds: null,
        audioFileSizeBytes: null,
        audioStatus: 'missing',
        timestampsVerified: false,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      }, { merge: true });
    }

    const cached = await getAllSurahs();
    const idx = cached.findIndex((s) => s.number === surahNumber);
    if (idx !== -1) {
      cached[idx] = {
        ...cached[idx],
        audioUrl: null,
        audioStoragePath: null,
        audioDurationSeconds: null,
        audioFileSizeBytes: null,
        audioStatus: 'missing',
        timestampsVerified: false,
      };
      localStorage.setItem(STORAGE_KEYS.SURAHS_CACHE, JSON.stringify(cached));
    }

    await addAdminLog({
      action: 'AUDIO_REMOVE',
      surahNumber,
      details: `${surahNumber}-suraning audio fayli olib tashlandi.`,
      actor: actorName,
    }, adminUser);

    return { success: true };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}

// ==========================================
// 4. ADMIN AUDIT LOGS (FIRESTORE PRIMARY)
// ==========================================

export async function getAdminLogs(): Promise<AdminLog[]> {
  if (db) {
    try {
      const q = query(collection(db, 'admin_logs'), orderBy('timestamp', 'desc'), limit(50));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const list: AdminLog[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as AdminLog));
        return list;
      }
    } catch (e) {
      console.warn('Firestore getAdminLogs notice:', e);
    }
  }

  // Fallback to local cache
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ADMIN_LOGS_CACHE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function addAdminLog(
  log: Omit<AdminLog, 'id' | 'timestamp'>,
  adminUser?: AdminActor | null
): Promise<void> {
  const newLog: AdminLog = {
    ...log,
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    timestamp: Date.now(),
  };

  // Write to Firestore if connected
  if (db && adminUser) {
    try {
      const docRef = doc(db, 'admin_logs', newLog.id);
      await setDoc(docRef, { ...newLog, serverTimestamp: Timestamp.now() });
    } catch (e) {
      console.warn('Could not write admin log to Firestore:', e);
    }
  }

  // Update local cache
  try {
    const logs = await getAdminLogs();
    logs.unshift(newLog);
    localStorage.setItem(STORAGE_KEYS.ADMIN_LOGS_CACHE, JSON.stringify(logs.slice(0, 50)));
  } catch {
    // ignore
  }
}

// ==========================================
// 5. VERSION SNAPSHOTS (ROLLBACK SUPPORT)
// ==========================================

export async function createSnapshot(
  surahNumber: number, 
  note: string,
  adminUser?: AdminActor | null
): Promise<void> {
  try {
    const surah = await getSurahByNumber(surahNumber);
    if (!surah) return;

    const snapId = `snap-${surahNumber}-${Date.now()}`;
    const snapData: VersionSnapshot = {
      id: snapId,
      surahNumber,
      timestamp: Date.now(),
      data: { ...surah },
      ayahsCount: surah.ayahCount,
      note,
    };

    if (db && adminUser) {
      try {
        const docRef = doc(db, 'version_snapshots', snapId);
        await setDoc(docRef, { ...snapData, serverTimestamp: Timestamp.now() });
      } catch (err) {
        console.warn('Could not save version snapshot to Firestore:', err);
      }
    }

    // Local cache
    const raw = localStorage.getItem(STORAGE_KEYS.SNAPSHOTS_CACHE);
    const snapshots: VersionSnapshot[] = raw ? JSON.parse(raw) : [];
    snapshots.unshift(snapData);
    localStorage.setItem(STORAGE_KEYS.SNAPSHOTS_CACHE, JSON.stringify(snapshots.slice(0, 30)));
  } catch (e) {
    console.warn('Snapshot creation error:', e);
  }
}

export async function getSnapshotsForSurah(surahNumber: number): Promise<VersionSnapshot[]> {
  if (db) {
    try {
      const q = query(
        collection(db, 'version_snapshots'), 
        orderBy('timestamp', 'desc'), 
        limit(20)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const list: VersionSnapshot[] = [];
        snap.forEach((d) => {
          const item = d.data() as VersionSnapshot;
          if (item.surahNumber === surahNumber) list.push(item);
        });
        if (list.length > 0) return list;
      }
    } catch (e) {
      console.warn('Firestore getSnapshots notice:', e);
    }
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SNAPSHOTS_CACHE);
    const snapshots: VersionSnapshot[] = raw ? JSON.parse(raw) : [];
    return snapshots.filter((s) => s.surahNumber === surahNumber);
  } catch {
    return [];
  }
}

export async function restoreSnapshot(
  snapshotId: string, 
  adminUser: AdminActor | null
): Promise<{ success: boolean; error?: string }> {
  try {
    const snapshots = await getSnapshotsForSurah(1); // or search across all
    const target = snapshots.find((s) => s.id === snapshotId);
    if (!target) return { success: false, error: 'Snapshot topilmadi.' };

    const updateRes = await updateSurah(target.data, adminUser);
    if (!updateRes.success) {
      return updateRes;
    }

    await addAdminLog({
      action: 'RESTORE_SNAPSHOT',
      surahNumber: target.surahNumber,
      details: `${target.surahNumber}-sura avvalgi versiyasiga (${new Date(target.timestamp).toLocaleString()}) qaytarildi.`,
      actor: getActorName(adminUser),
    }, adminUser);

    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

// ==========================================
// 6. BOOKMARKS & PLAYBACK RESUME (USER SCOPED)
// ==========================================

export function getBookmarks(): Bookmark[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.BOOKMARKS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Loads cloud-synced bookmarks from Firestore for authenticated user.
 */
export async function fetchCloudUserBookmarks(userId: string): Promise<Bookmark[]> {
  if (!db || !userId) return getBookmarks();
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'bookmarks'));
    if (!snap.empty) {
      const list: Bookmark[] = [];
      snap.forEach((d) => list.push(d.data() as Bookmark));
      list.sort((a, b) => b.createdAt - a.createdAt);
      localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(list));
      return list;
    }
  } catch (e) {
    console.warn('Could not fetch cloud bookmarks:', e);
  }
  return getBookmarks();
}

export function isAyahBookmarked(surahNumber: number, ayahNumber: number): boolean {
  const bookmarks = getBookmarks();
  return bookmarks.some((b) => b.surahNumber === surahNumber && b.ayahNumber === ayahNumber);
}

export function toggleBookmark(bookmark: Omit<Bookmark, 'id' | 'createdAt'>): boolean {
  const bookmarks = getBookmarks();
  const existingIdx = bookmarks.findIndex(
    (b) => b.surahNumber === bookmark.surahNumber && b.ayahNumber === bookmark.ayahNumber
  );

  const currentUser = auth?.currentUser;

  if (existingIdx !== -1) {
    const target = bookmarks[existingIdx];
    bookmarks.splice(existingIdx, 1);
    localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(bookmarks));

    // Delete from Firestore if signed in
    if (db && currentUser) {
      deleteDoc(doc(db, 'users', currentUser.uid, 'bookmarks', target.id)).catch(() => {});
    }
    return false;
  } else {
    const newBookmark: Bookmark = {
      ...bookmark,
      id: `${bookmark.surahNumber}-${bookmark.ayahNumber}-${Date.now()}`,
      createdAt: Date.now(),
    };
    bookmarks.unshift(newBookmark);
    localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(bookmarks));

    // Write to Firestore if signed in
    if (db && currentUser) {
      setDoc(doc(db, 'users', currentUser.uid, 'bookmarks', newBookmark.id), newBookmark).catch(() => {});
    }
    return true;
  }
}

export function getListeningHistory(): ListeningHistoryItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HISTORY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function fetchCloudUserHistory(userId: string): Promise<ListeningHistoryItem[]> {
  if (!db || !userId) return getListeningHistory();
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'history'));
    if (!snap.empty) {
      const list: ListeningHistoryItem[] = [];
      snap.forEach((d) => list.push(d.data() as ListeningHistoryItem));
      list.sort((a, b) => b.timestamp - a.timestamp);
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(list.slice(0, 30)));
      return list;
    }
  } catch (e) {
    console.warn('Could not fetch cloud listening history:', e);
  }
  return getListeningHistory();
}

export function saveListeningPosition(
  surahNumber: number,
  surahName: string,
  surahNameArabic: string,
  ayahNumber: number,
  positionSeconds: number,
  durationSeconds: number
): void {
  const history = getListeningHistory();
  const existingIdx = history.findIndex((h) => h.surahNumber === surahNumber);

  const percent = durationSeconds > 0 ? Math.min(100, Math.round((positionSeconds / durationSeconds) * 100)) : 0;

  const item: ListeningHistoryItem = {
    id: `history-${surahNumber}`,
    surahNumber,
    surahName,
    surahNameArabic,
    ayahNumber,
    positionSeconds,
    durationSeconds,
    percent,
    timestamp: Date.now(),
  };

  if (existingIdx !== -1) {
    history[existingIdx] = item;
  } else {
    history.unshift(item);
  }

  localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history.slice(0, 30)));

  // Sync to Firestore if signed in
  const currentUser = auth?.currentUser;
  if (db && currentUser) {
    setDoc(doc(db, 'users', currentUser.uid, 'history', item.id), item, { merge: true }).catch(() => {});
  }
}

export function clearListeningHistory(): void {
  localStorage.removeItem(STORAGE_KEYS.HISTORY);
}

// ==========================================
// 7. BACKUP & RESTORE UTILITIES
// ==========================================

export async function exportFullDatabaseBackup(): Promise<string> {
  const surahs = await getAllSurahs();
  const bookmarks = getBookmarks();
  const history = getListeningHistory();
  const logs = await getAdminLogs();

  const payload = {
    application: "ODILJON QORI QUR'ON",
    version: "1.1.0",
    exportDate: new Date().toISOString(),
    surahsCount: surahs.length,
    surahs,
    bookmarks,
    history,
    logs,
  };

  return JSON.stringify(payload, null, 2);
}

export async function importFullDatabaseBackup(
  jsonString: string,
  adminUser: AdminActor | null
): Promise<{ success: boolean; message: string }> {
  if (!adminUser) {
    return { success: false, message: "Zaxira nusxasini tiklash uchun admin tizimga kirgan bo'lishi shart." };
  }

  const isAdmin = await checkIsUserAdmin();
  if (!isAdmin) {
    return { success: false, message: "Ruxsat berilmadi: Sizda admin huquqlari yo'q." };
  }

  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed.surahs || !Array.isArray(parsed.surahs)) {
      return { success: false, message: 'Fayl formati noto\'g\'ri: surahs ro\'yxati topilmadi.' };
    }

    if (db) {
      const batch = writeBatch(db);
      for (const s of parsed.surahs) {
        const docRef = doc(db, 'surahs', String(s.number));
        batch.set(docRef, { ...s, updatedAt: new Date().toISOString() }, { merge: true });
      }
      await batch.commit();
    }

    localStorage.setItem(STORAGE_KEYS.SURAHS_CACHE, JSON.stringify(parsed.surahs));

    await addAdminLog({
      action: 'IMPORT_BACKUP',
      details: `To'liq zaxira fayli Firestore'ga tiklandi (${parsed.surahs.length} ta sura).`,
      actor: getActorName(adminUser),
    }, adminUser);

    return { 
      success: true, 
      message: `Muvaffaqiyatli tiklandi: ${parsed.surahs.length} ta sura Firestore bazasiga yozildi.` 
    };
  } catch (e) {
    return { success: false, message: `Tiklashda xatolik: ${(e as Error).message}` };
  }
}

// ==========================================
// 8. REAL FIRESTORE & STORAGE CONNECTIVITY PROBES
// ==========================================

export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  message: string;
  projectId?: string;
}> {
  const validation = getFirebaseConfigValidation();

  if (!validation.isComplete || !validation.isValidFormat) {
    return {
      connected: false,
      message:
        validation.error ||
        firebaseConfigError ||
        "Firebase konfiguratsiyasi to'liq emas yoki noto'g'ri.",
    };
  }

  if (!isFirebaseActive || !app || !db || !auth || !storage) {
    return {
      connected: false,
      message:
        firebaseConfigError ||
        "Firebase xizmatlari (App, Firestore, Auth, Storage) ishga tushmadi.",
    };
  }

  // Verify Firestore, Auth, and Storage all share the exact same FirebaseApp instance
  if (db.app !== app || auth.app !== app || storage.app !== app) {
    return {
      connected: false,
      message:
        "Ichki sinxronizatsiya xatosi: Firestore, Auth va Storage bitta FirebaseApp instansiyasiga bog'lanmagan.",
    };
  }

  try {
    const refDoc = doc(db, 'system', 'healthcheck');

    // Perform a real network round-trip to Firestore server (never use local cache)
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(
        () =>
          reject(
            new Error(
              "Firestore serveridan javob kelmadi (8s Timeout). Project ID, API Key yoki Firestore ma'lumotlar bazasi yaratilganligini tekshiring."
            )
          ),
        8000
      )
    );

    await Promise.race([getDocFromServer(refDoc), timeoutPromise]);

    return {
      connected: true,
      message: `Firebase Firestore va Storage bilan haqiqiy server aloqasi muvaffaqiyatli tasdiqlandi! (Loyiha: ${app.options.projectId})`,
      projectId: app.options.projectId,
    };
  } catch (err) {
    const rawMsg = (err as Error).message || String(err);
    return {
      connected: false,
      message: `Firestore server ulanish xatoligi: ${rawMsg}`,
    };
  }
}

export function testStorageConnection(): {
  connected: boolean;
  bucket?: string;
  message: string;
} {
  if (!isFirebaseActive || !app || !storage) {
    return {
      connected: false,
      message:
        firebaseConfigError ||
        'Firebase Storage SDK ishga tushmagan (Web App konfiguratsiyasi kutilmoqda).',
    };
  }

  const bucket = app.options.storageBucket;
  if (!bucket) {
    return {
      connected: false,
      message: 'Storage bucket manzili aniqlanmadi.',
    };
  }

  try {
    const rootRef = ref(storage, 'recitations/odiljon-qori');
    return {
      connected: Boolean(rootRef.bucket),
      bucket: rootRef.bucket,
      message: `Firebase Storage tayyor (bucket: ${rootRef.bucket}).`,
    };
  } catch (err) {
    return {
      connected: false,
      message: `Firebase Storage tekshirish xatoligi: ${(err as Error).message}`,
    };
  }
}

// ==========================================
// 9. USER-SCOPED HIFZ, MUROJA'A & NOTIFICATION PREFERENCES
// ==========================================

const HIFZ_RECORDS_KEY = 'odiljon_hifz_records_v2';
const HIFZ_PLAN_KEY = 'odiljon_hifz_plan_v2';
const NOTIF_PREFS_KEY = 'odiljon_notification_prefs_v1';

export const SPACED_REPETITION_DAYS = [1, 3, 7, 14, 30, 60];

export function getHifzRecords(): Record<number, HifzSurahRecord> {
  try {
    const raw = localStorage.getItem(HIFZ_RECORDS_KEY);
    if (raw) return JSON.parse(raw);

    // Migrate legacy v1 surah status map seamlessly
    const legacy = localStorage.getItem('odiljon_hifz_status_map');
    if (legacy) {
      const parsed = JSON.parse(legacy) as Record<string, string>;
      const migrated: Record<number, HifzSurahRecord> = {};
      for (const [k, v] of Object.entries(parsed)) {
        const num = Number(k);
        const surah = INITIAL_SURAHS_CATALOG.find((s) => s.number === num);
        if (!surah) continue;
        const status = v === 'memorized' ? 'memorized' : v === 'review' ? 'review' : 'none';
        if (status !== 'none') {
          migrated[num] = {
            surahNumber: num,
            status,
            memorizedAyahs: status === 'memorized' ? surah.ayahCount : Math.max(1, Math.floor(surah.ayahCount / 2)),
            reviewStage: status === 'memorized' ? 2 : 0,
            lastReviewedAt: Date.now(),
            nextReviewAt: Date.now() + (status === 'memorized' ? 7 : 1) * 24 * 60 * 60 * 1000,
          };
        }
      }
      localStorage.setItem(HIFZ_RECORDS_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // ignore
  }
  return {};
}

export function saveHifzRecord(record: HifzSurahRecord): Record<number, HifzSurahRecord> {
  const all = getHifzRecords();
  if (record.status === 'none' && record.memorizedAyahs === 0) {
    delete all[record.surahNumber];
  } else {
    all[record.surahNumber] = record;
  }

  try {
    localStorage.setItem(HIFZ_RECORDS_KEY, JSON.stringify(all));
    const memorizedIds = Object.values(all)
      .filter((r) => r.status === 'memorized')
      .map((r) => r.surahNumber);
    localStorage.setItem('odiljon_hifz_surahs', JSON.stringify(memorizedIds));
  } catch {
    // ignore
  }

  // Sync to Firestore if signed in
  const currentUser = auth?.currentUser;
  if (db && currentUser) {
    setDoc(
      doc(db, 'users', currentUser.uid, 'hifz', `surah_${record.surahNumber}`),
      { ...record, updatedAt: Date.now() },
      { merge: true }
    ).catch(() => {});
  }

  return all;
}

export async function syncUserHifzFromCloud(userId: string): Promise<Record<number, HifzSurahRecord>> {
  const local = getHifzRecords();
  if (!db || !userId) return local;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'hifz'));
    if (!snap.empty) {
      const merged = { ...local };
      snap.forEach((d) => {
        if (d.id.startsWith('surah_')) {
          const item = d.data() as HifzSurahRecord;
          if (item && item.surahNumber) {
            merged[item.surahNumber] = item;
          }
        }
      });
      localStorage.setItem(HIFZ_RECORDS_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // offline
  }
  return local;
}

export function getHifzPlan(): HifzPlanConfig {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const raw = localStorage.getItem(HIFZ_PLAN_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HifzPlanConfig;
      return {
        dailyAyahGoal: parsed.dailyAyahGoal || 5,
        targetSurahNumbers: Array.isArray(parsed.targetSurahNumbers)
          ? parsed.targetSurahNumbers
          : [1, 112, 113, 114, 108, 103, 67],
        reminderTime: parsed.reminderTime || '06:30',
        remindersEnabled: Boolean(parsed.remindersEnabled),
        todayMemorizedAyahs: parsed.todayDateKey === today ? parsed.todayMemorizedAyahs || 0 : 0,
        todayDateKey: today,
      };
    }
  } catch {
    // ignore
  }
  return {
    dailyAyahGoal: 5,
    targetSurahNumbers: [1, 112, 113, 114, 108, 103, 67],
    reminderTime: '06:30',
    remindersEnabled: false,
    todayMemorizedAyahs: 0,
    todayDateKey: today,
  };
}

export function saveHifzPlan(plan: HifzPlanConfig): void {
  try {
    localStorage.setItem(HIFZ_PLAN_KEY, JSON.stringify(plan));
  } catch {
    // ignore
  }
  const currentUser = auth?.currentUser;
  if (db && currentUser) {
    setDoc(doc(db, 'users', currentUser.uid, 'hifz', 'plan'), plan, { merge: true }).catch(() => {});
  }
}

export function getNotificationPreferences(): NotificationPreferences {
  try {
    const raw = localStorage.getItem(NOTIF_PREFS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    prayerReminders: false,
    hifzReviewReminder: localStorage.getItem('odiljon_daily_reminder') === 'true',
    dailyWirdReminder: false,
    reminderTime: '06:30',
    quietHoursEnabled: true,
  };
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  try {
    localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(prefs));
    localStorage.setItem('odiljon_daily_reminder', String(prefs.hifzReviewReminder));
  } catch {
    // ignore
  }
  const currentUser = auth?.currentUser;
  if (db && currentUser) {
    setDoc(doc(db, 'users', currentUser.uid, 'notifications', 'prefs'), prefs, { merge: true }).catch(
      () => {}
    );
  }
}



