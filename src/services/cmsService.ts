/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Client Service for Verified Quran Text, AI Assistant & Admin CMS
 */

import type {
  Ayah,
  EducationLesson,
  PrayerTimeOverride,
  QariProfile,
} from '../types/quran';
import { getAdminCsrfHeaders } from './adminAuthService';

export interface VerifiedSurahResponse {
  ok: boolean;
  surahNumber: number;
  verified?: boolean;
  offline?: boolean;
  source?: string;
  ayahs?: Ayah[];
  error?: string;
}

export async function fetchVerifiedSurahAyahs(
  surahNumber: number
): Promise<VerifiedSurahResponse> {
  try {
    const resp = await fetch(`/api/quran/surah/${surahNumber}`);
    const data = (await resp.json().catch(() => null)) as VerifiedSurahResponse | null;
    if (!resp.ok || !data || !data.ok) {
      return {
        ok: false,
        surahNumber,
        offline: Boolean(data?.offline),
        error: data?.error || `HTTP ${resp.status}`,
      };
    }
    return data;
  } catch (err: any) {
    return {
      ok: false,
      surahNumber,
      offline: true,
      error: err?.message || "Tarmoq xatosi",
    };
  }
}

// =========================================================================
// AI QURAN ASSISTANT CLIENT
// =========================================================================

export interface AiStatusResponse {
  available: boolean;
  model: string;
  message: string;
}

export async function fetchAiAssistantStatus(): Promise<AiStatusResponse> {
  try {
    const resp = await fetch('/api/ai/status');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return (await resp.json()) as AiStatusResponse;
  } catch {
    return {
      available: false,
      model: 'gemini-4-hydrogen',
      message: "AI yordamchi holatini tekshirib bo'lmadi.",
    };
  }
}

export interface AiChatTurn {
  role: 'user' | 'model';
  text: string;
}

export async function askAiQuranAssistant(params: {
  prompt: string;
  surahContext?: string;
  history?: AiChatTurn[];
}): Promise<{ ok: boolean; reply?: string; disclaimer?: string; error?: string }> {
  try {
    const resp = await fetch('/api/ai/quran-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `Server xatosi (HTTP ${resp.status})`,
      };
    }
    return {
      ok: true,
      reply: data.reply,
      disclaimer: data.disclaimer,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: `Tarmoq xatosi: ${err?.message || "Aloqa uzildi"}`,
    };
  }
}

// =========================================================================
// CMS: QARI PROFILES, PRAYER TIME OVERRIDES, EDUCATION & ANALYTICS
// =========================================================================

export async function fetchQariProfiles(): Promise<QariProfile[]> {
  try {
    const resp = await fetch('/api/cms/qaris');
    const data = await resp.json().catch(() => null);
    return Array.isArray(data?.qaris) ? data.qaris : [];
  } catch {
    return [];
  }
}

export async function saveQariProfile(
  profile: Omit<QariProfile, 'updatedAt'>
): Promise<{ ok: boolean; qari?: QariProfile; error?: string }> {
  try {
    const resp = await fetch('/api/cms/qaris', {
      method: 'POST',
      credentials: 'include',
      headers: getAdminCsrfHeaders(true),
      body: JSON.stringify(profile),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true, qari: data.qari };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Tarmoq xatosi' };
  }
}

export async function fetchPrayerOverrides(): Promise<Record<string, PrayerTimeOverride>> {
  try {
    const resp = await fetch('/api/cms/prayer-overrides');
    const data = await resp.json().catch(() => null);
    return data?.overrides && typeof data.overrides === 'object' ? data.overrides : {};
  } catch {
    return {};
  }
}

export async function savePrayerOverride(
  cityId: string,
  payload: {
    cityName: string;
    dateKey?: string;
    times: PrayerTimeOverride['times'];
    note: string;
    sourceLabel: string;
  }
): Promise<{ ok: boolean; override?: PrayerTimeOverride; error?: string }> {
  try {
    const resp = await fetch(`/api/cms/prayer-overrides/${encodeURIComponent(cityId)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: getAdminCsrfHeaders(true),
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true, override: data.override };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Tarmoq xatosi' };
  }
}

export async function deletePrayerOverride(
  cityId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch(`/api/cms/prayer-overrides/${encodeURIComponent(cityId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAdminCsrfHeaders(false),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Tarmoq xatosi' };
  }
}

export async function fetchEducationLessons(): Promise<EducationLesson[]> {
  try {
    const resp = await fetch('/api/cms/education');
    const data = await resp.json().catch(() => null);
    return Array.isArray(data?.lessons) ? data.lessons : [];
  } catch {
    return [];
  }
}

export async function saveEducationLesson(
  lesson: Omit<EducationLesson, 'updatedAt'>
): Promise<{ ok: boolean; lesson?: EducationLesson; error?: string }> {
  try {
    const resp = await fetch(`/api/cms/education/${encodeURIComponent(lesson.id)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: getAdminCsrfHeaders(true),
      body: JSON.stringify(lesson),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true, lesson: data.lesson };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Tarmoq xatosi' };
  }
}

export async function deleteEducationLesson(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const resp = await fetch(`/api/cms/education/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAdminCsrfHeaders(false),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Tarmoq xatosi' };
  }
}

export interface AdminAnalyticsMetrics {
  persistenceMode: string;
  registeredUsersCount: number | null;
  firestoreSurahsDocs: number | null;
  prayerOverridesCount: number;
  educationLessonsCount: number;
  qarisCount: number;
  note?: string;
}

export async function fetchAdminAnalytics(): Promise<{
  ok: boolean;
  data?: AdminAnalyticsMetrics;
  error?: string;
}> {
  try {
    const resp = await fetch('/api/cms/analytics', {
      credentials: 'include',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return {
      ok: true,
      data: {
        persistenceMode: data.persistenceMode,
        ...data.metrics,
      },
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Tarmoq xatosi' };
  }
}

// =========================================================================
// ADMIN SERVER BACKUP, AUDIO INTEGRITY CHECK & SNAPSHOT-FIRST RESTORE
// =========================================================================

export interface ServerBackupPayload {
  ok: true;
  schemaVersion: string;
  exportedAt: string;
  exportedBy: string;
  persistenceMode: string;
  counts: Record<string, number>;
  audioIntegrity: {
    checked: boolean;
    warningsCount: number;
    issues: Array<{ surahId: string; issue: string }>;
  };
  collections: Record<string, any>;
}

export interface ServerSnapshotSummary {
  id: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  counts: Record<string, number>;
}

export async function downloadServerBackup(): Promise<{
  ok: boolean;
  backup?: ServerBackupPayload;
  error?: string;
}> {
  try {
    const resp = await fetch('/api/cms/backup', {
      method: 'GET',
      credentials: 'include',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Server zaxirasi olinmadi (HTTP ${resp.status}).` };
    }
    return { ok: true, backup: data as ServerBackupPayload };
  } catch (err: any) {
    return { ok: false, error: `Tarmoq xatosi: ${err?.message || 'Aloqa uzildi'}` };
  }
}

export async function fetchServerSnapshots(): Promise<{
  ok: boolean;
  snapshots: ServerSnapshotSummary[];
  error?: string;
}> {
  try {
    const resp = await fetch('/api/cms/snapshots', {
      method: 'GET',
      credentials: 'include',
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        snapshots: [],
        error: data?.error || `Snapshotlar yuklanmadi (HTTP ${resp.status}).`,
      };
    }
    return {
      ok: true,
      snapshots: Array.isArray(data.snapshots) ? data.snapshots : [],
    };
  } catch (err: any) {
    return { ok: false, snapshots: [], error: err?.message || 'Tarmoq xatosi' };
  }
}

export async function restoreServerBackup(
  backup: unknown,
  confirmRestore: boolean
): Promise<{
  ok: boolean;
  snapshotId?: string;
  restoredCounts?: Record<string, number>;
  message?: string;
  error?: string;
}> {
  try {
    const resp = await fetch('/api/cms/restore', {
      method: 'POST',
      credentials: 'include',
      headers: getAdminCsrfHeaders(true),
      body: JSON.stringify({ confirmRestore, backup }),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        snapshotId: data?.snapshotId,
        error: data?.error || `Zaxirani tiklash rad etildi (HTTP ${resp.status}).`,
      };
    }
    return {
      ok: true,
      snapshotId: data.snapshotId,
      restoredCounts: data.restoredCounts,
      message: data.message,
    };
  } catch (err: any) {
    return { ok: false, error: `Tarmoq xatosi: ${err?.message || 'Aloqa uzildi'}` };
  }
}

