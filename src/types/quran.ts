/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI QUR'ON - Domain Data Types
 */

export type RevelationType = 'Makkah' | 'Madinah';

export type AudioStatus = 'missing' | 'uploaded_unverified' | 'verified';

export type ContentStatus = 'missing' | 'uploaded_unverified' | 'verified' | 'published';

export type TimestampStatus = 'missing' | 'unverified' | 'verified';

export interface Ayah {
  id: string; // e.g., "1-1"
  surahNumber: number;
  ayahNumber: number;
  textArabic: string; // Authentic Uthmani script
  textUzbek?: string; // Uzbek translation
  transliteration?: string; // Latin transliteration
  juzNumber: number;
  pageNumber: number;
  startMs: number | null; // Timestamp start in milliseconds
  endMs: number | null; // Timestamp end in milliseconds
  timestampStatus: TimestampStatus;
  isSajdah?: boolean;
  textSource?: string;
}

export interface Surah {
  id: number; // 1 to 114
  number: number;
  nameArabic: string;
  nameTransliteration: string;
  nameUzbek: string;
  nameMeaning: string;
  revelationType: RevelationType;
  revelationOrder: number;
  ayahCount: number;
  juzNumbers: number[];
  startPage: number;

  // Audio details
  audioStatus: AudioStatus;
  audioUrl?: string | null;
  audioDurationSeconds?: number | null;
  audioStoragePath?: string | null;
  audioFileSizeBytes?: number | null;
  qariId?: string;

  // Publishing & Verification status
  isPublished: boolean;
  contentStatus: ContentStatus;
  timestampsVerified: boolean;
  textVerified: boolean;

  // Metadata
  updatedAt?: string;
  updatedBy?: string;
}

export interface Bookmark {
  id: string;
  surahNumber: number;
  ayahNumber: number;
  surahName: string;
  textArabic: string;
  textUzbek?: string;
  timestampMs?: number;
  note?: string;
  createdAt: number;
}

export interface ListeningHistoryItem {
  id: string;
  surahNumber: number;
  surahName: string;
  surahNameArabic: string;
  ayahNumber: number;
  positionSeconds: number;
  durationSeconds: number;
  percent: number;
  timestamp: number;
}

export interface AdminLog {
  id: string;
  timestamp: number;
  action: string;
  surahNumber?: number;
  details: string;
  actor: string;
}

export interface VersionSnapshot {
  id: string;
  surahNumber: number;
  timestamp: number;
  data: Surah;
  ayahsCount: number;
  note: string;
}

export type RepeatMode = 'off' | 'ayah' | 'surah' | 'playlist';

export interface QariProfile {
  id: string;
  name: string;
  riwayah: string;
  country: string;
  bio: string;
  isPrimary: boolean;
  updatedAt: string;
}

export type CalculationMethodId = 'uzbekistan' | 'mwl' | 'karachi' | 'isna' | 'umm_al_qura';
export type MadhhabId = 'hanafi' | 'shafii';

export interface PrayerTimesSchedule {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
}

export interface PrayerTimeOverride {
  cityId: string;
  cityName: string;
  dateKey?: string; // Optional YYYY-MM-DD; empty means standing city override
  times: PrayerTimesSchedule;
  note: string;
  sourceLabel: string;
  protectedByAdmin: true;
  updatedAt: string;
  updatedBy: string;
}

export interface EducationLesson {
  id: string;
  category: 'tajwid' | 'hifz' | 'makharij';
  title: string;
  arabicTitle: string;
  letters?: string;
  summary: string;
  exampleArabic: string;
  exampleNote: string;
  isPublished: boolean;
  updatedAt: string;
}

export type HifzStatus = 'none' | 'in_progress' | 'review' | 'memorized';

export interface HifzSurahRecord {
  surahNumber: number;
  status: HifzStatus;
  memorizedAyahs: number; // 0..surah.ayahCount
  reviewStage: number; // 0..5 -> spaced repetition interval index (1d, 3d, 7d, 14d, 30d, 60d)
  lastReviewedAt: number | null;
  nextReviewAt: number | null;
  notes?: string;
}

export interface HifzPlanConfig {
  dailyAyahGoal: number;
  targetSurahNumbers: number[];
  reminderTime: string; // e.g. "06:30"
  remindersEnabled: boolean;
  todayMemorizedAyahs: number;
  todayDateKey: string;
}

export interface NotificationPreferences {
  prayerReminders: boolean;
  hifzReviewReminder: boolean;
  dailyWirdReminder: boolean;
  reminderTime: string;
  quietHoursEnabled: boolean;
}
