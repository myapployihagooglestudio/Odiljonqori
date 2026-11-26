/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Dedicated User Profile & Personal Worship Statistics View
 */

import React, { useEffect, useState, useMemo } from 'react';
import {
  User,
  LogIn,
  LogOut,
  Cloud,
  CloudOff,
  GraduationCap,
  Bookmark,
  Clock,
  Sparkles,
  Award,
  Bell,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { auth, isFirebaseActive } from '../services/firebase';
import {
  getBookmarks,
  getListeningHistory,
  getHifzRecords,
  getHifzPlan,
  fetchCloudUserBookmarks,
  fetchCloudUserHistory,
  syncUserHifzFromCloud,
  getNotificationPreferences,
} from '../services/storageService';
import { INITIAL_SURAHS_CATALOG } from '../data/surahsCatalog';
import { SurfaceCard, ProgressRing, FeedbackBanner } from '../components/ui/DesignPrimitives';
import { PrimaryRoute } from '../components/common/Header';
import type { HifzSurahRecord } from '../types/quran';

interface ProfileViewProps {
  onNavigateCabinet: (tab: PrimaryRoute) => void;
  onNavigateHub: (subSection: string) => void;
  onOpenSurah: (surahNumber: number) => void;
}

const TOTAL_QURAN_AYAHS = 6236;

export const ProfileView: React.FC<ProfileViewProps> = ({
  onNavigateCabinet,
  onNavigateHub,
  onOpenSurah,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(auth?.currentUser || null);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);
  const [hifzRecords, setHifzRecords] = useState<Record<number, HifzSurahRecord>>(() => getHifzRecords());

  const bookmarks = useMemo(() => getBookmarks(), [firebaseUser]);
  const history = useMemo(() => getListeningHistory(), [firebaseUser]);
  const hifzPlan = useMemo(() => getHifzPlan(), [hifzRecords]);
  const notifPrefs = useMemo(() => getNotificationPreferences(), []);

  const todayDhikr = useMemo(() => {
    try {
      const key = `odiljon_dhikr_${new Date().toISOString().slice(0, 10)}`;
      return Number(localStorage.getItem(key) || '0');
    } catch {
      return 0;
    }
  }, []);

  const quizBestScore = useMemo(() => {
    try {
      return localStorage.getItem('odiljon_quiz_best_score') || null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (u) {
        const [, , syncedHifz] = await Promise.all([
          fetchCloudUserBookmarks(u.uid),
          fetchCloudUserHistory(u.uid),
          syncUserHifzFromCloud(u.uid),
        ]);
        setHifzRecords(syncedHifz);
      }
    });
    return () => unsub();
  }, []);

  const handleGoogleUserSignIn = async () => {
    if (!auth || !isFirebaseActive) {
      setSyncNotice({
        type: 'info',
        text: "Bulutli sinxronlash uchun Firebase Web App konfiguratsiyasi ulanishi kerak. Hozircha barcha statistikangiz qurilmangizda xavfsiz saqlanmoqda.",
      });
      return;
    }
    setAuthBusy(true);
    setSyncNotice(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const res = await signInWithPopup(auth, provider);
      const synced = await syncUserHifzFromCloud(res.user.uid);
      await fetchCloudUserBookmarks(res.user.uid);
      await fetchCloudUserHistory(res.user.uid);
      setHifzRecords(synced);
      setSyncNotice({
        type: 'success',
        text: `Xush kelibsiz, ${res.user.displayName || res.user.email}! Xatcho'plar, tarix va Hifz rejangiz bulut bilan sinxronlandi.`,
      });
    } catch (err: any) {
      setSyncNotice({
        type: 'error',
        text: err?.code === 'auth/popup-closed-by-user'
          ? 'Kirish oynasi yopildi.'
          : `Hisobga kirishda xatolik: ${err?.message || 'nomalum xato'}`,
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOutUser = async () => {
    if (!auth) return;
    await signOut(auth).catch(() => {});
    setFirebaseUser(null);
    setSyncNotice({
      type: 'info',
      text: "Hisobdan chiqildi. Mahalliy qurilmadagi ma'lumotlaringiz saqlanib qoladi.",
    });
  };

  const stats = useMemo(() => {
    const records = Object.values(hifzRecords);
    const memorizedSurahs = records.filter((r) => r.status === 'memorized').length;
    const inProgressSurahs = records.filter(
      (r) => r.status === 'in_progress' || r.status === 'review'
    ).length;
    const totalMemorizedAyahs = records.reduce((sum, r) => sum + (r.memorizedAyahs || 0), 0);
    const now = Date.now();
    const dueReviews = records.filter(
      (r) => r.nextReviewAt !== null && r.nextReviewAt <= now && r.status !== 'none'
    );
    const totalListeningMinutes = Math.round(
      history.reduce((sum, h) => sum + (h.positionSeconds || 0), 0) / 60
    );
    return {
      memorizedSurahs,
      inProgressSurahs,
      totalMemorizedAyahs,
      quranAyahPercent: Math.min(100, Number(((totalMemorizedAyahs / TOTAL_QURAN_AYAHS) * 100).toFixed(1))),
      dueReviewsCount: dueReviews.length,
      dueReviewFirstSurah: dueReviews[0]?.surahNumber ?? null,
      totalListeningMinutes,
    };
  }, [hifzRecords, history]);

  const activeRemindersCount = [
    notifPrefs.prayerReminders,
    notifPrefs.hifzReviewReminder,
    notifPrefs.dailyWirdReminder,
  ].filter(Boolean).length;

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-28">
      {/* Personal Cabinet Sub-Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {(
          [
            { id: 'profile', label: 'Profil va Statistika' },
            { id: 'favorites', label: 'Sevimlilar' },
            { id: 'history', label: 'Tinglash tarixi' },
            { id: 'settings', label: 'Bildirishnomalar va Sozlamalar' },
            { id: 'admin', label: 'Boshqaruv Markazi' },
          ] as Array<{ id: PrimaryRoute; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigateCabinet(item.id)}
            className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
              item.id === 'profile'
                ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {syncNotice && (
        <FeedbackBanner
          type={syncNotice.type}
          message={syncNotice.text}
          onDismiss={() => setSyncNotice(null)}
        />
      )}

      {/* Identity & Sync Hero Plate */}
      <SurfaceCard elevated padding="lg" className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          {firebaseUser?.photoURL ? (
            <img
              src={firebaseUser.photoURL}
              alt={firebaseUser.displayName || 'Foydalanuvchi'}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl border border-[var(--border-default)] object-cover shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-[var(--accent-primary-soft)] border border-[var(--border-default)] flex items-center justify-center text-[var(--text-accent)] shrink-0">
              <User className="w-7 h-7" />
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
              {firebaseUser ? (
                <>
                  <Cloud className="w-3.5 h-3.5 text-[var(--state-success)]" />
                  <span className="text-[var(--state-success)]">Bulutli hisob ulangan (Firestore Sync)</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5" />
                  <span>Mahalliy profil (qurilmada saqlanadi)</span>
                </>
              )}
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] truncate">
              {firebaseUser?.displayName || "Qur'on Mutolaachisi"}
            </h1>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {firebaseUser?.email ||
                "Google hisobingizni ulasangiz, Hifz progressi, xatcho'plar va tarix barcha qurilmalarda sinxronlanadi."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {firebaseUser ? (
            <button
              type="button"
              onClick={handleSignOutUser}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--state-danger-bg)] text-[var(--state-danger)] border border-[var(--state-danger)]/30 text-xs font-semibold inline-flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Hisobdan chiqish</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleGoogleUserSignIn}
              disabled={authBusy}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs sm:text-sm font-bold inline-flex items-center gap-2 tactile-press disabled:opacity-60"
            >
              {authBusy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
              <span>Google bilan sinxronlash</span>
            </button>
          )}
        </div>
      </SurfaceCard>

      {/* Personal Worship & Learning Analytics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Hifz Mastery Overview */}
        <SurfaceCard padding="md" className="md:col-span-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
                <GraduationCap className="w-4 h-4" />
                <span>Hifz va Muroja&apos;a statistikasi</span>
              </p>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Qur&apos;on yodlash natijangiz
              </h2>
            </div>
            <ProgressRing
              percent={(stats.memorizedSurahs / 114) * 100}
              size={64}
              strokeWidth={4.5}
              label={`${stats.memorizedSurahs}/114`}
            />
          </div>

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)] text-center tabular-nums">
            <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)]">
              <p className="text-xl font-extrabold text-[var(--text-primary)]">
                {stats.totalMemorizedAyahs}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Yodlangan oyat</p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)]">
              <p className="text-xl font-extrabold text-[var(--text-accent)]">
                {hifzPlan.todayMemorizedAyahs}/{hifzPlan.dailyAyahGoal}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Bugungi reja</p>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-surface-muted)]">
              <p className="text-xl font-extrabold text-[var(--state-warning)]">
                {stats.dueReviewsCount}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Bugun muroja&apos;a</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              Umumiy Qur&apos;on ulushi: <strong className="text-[var(--text-primary)]">{stats.quranAyahPercent}%</strong> ({stats.totalMemorizedAyahs} / {TOTAL_QURAN_AYAHS} oyat)
            </span>
            <button
              type="button"
              onClick={() => onNavigateHub('hifz')}
              className="text-xs font-bold text-[var(--text-accent)] inline-flex items-center gap-1 hover:opacity-80 shrink-0"
            >
              <span>Hifz bo&apos;limi</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </SurfaceCard>

        {/* Daily Worship, Audio & Bookmarks Metrics */}
        <div className="md:col-span-6 grid grid-cols-2 gap-4">
          <SurfaceCard padding="md" className="flex flex-col justify-between gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {todayDhikr}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Bugungi zikrlar soni</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateHub('dhikr')}
              className="text-xs font-semibold text-[var(--text-accent)] self-start"
            >
              Tasbehni ochish →
            </button>
          </SurfaceCard>

          <SurfaceCard padding="md" className="flex flex-col justify-between gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
              <Bookmark className="w-4 h-4" />
            </div>
            <div>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {bookmarks.length}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">Sevimli oyatlar</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateCabinet('favorites')}
              className="text-xs font-semibold text-[var(--text-accent)] self-start"
            >
              Xatcho&apos;plar →
            </button>
          </SurfaceCard>

          <SurfaceCard padding="md" className="flex flex-col justify-between gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {stats.totalListeningMinutes} daq
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                {history.length} ta sura tinglangan
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateCabinet('history')}
              className="text-xs font-semibold text-[var(--text-accent)] self-start"
            >
              Tinglash tarixi →
            </button>
          </SurfaceCard>

          <SurfaceCard padding="md" className="flex flex-col justify-between gap-3">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {activeRemindersCount} / 3
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Faol eslatmalar ({notifPrefs.reminderTime})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateCabinet('settings')}
              className="text-xs font-semibold text-[var(--text-accent)] self-start"
            >
              Eslatmalarni sozlash →
            </button>
          </SurfaceCard>
        </div>
      </div>

      {/* Muroja'a Due Queue & Quiz Record */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <SurfaceCard padding="md" className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Takrorlash (Muroja&apos;a) navbati
            </h3>
            <span className="text-xs text-[var(--text-accent)] font-semibold tabular-nums">
              {stats.dueReviewsCount} ta kutilmoqda
            </span>
          </div>

          {stats.dueReviewFirstSurah ? (
            <div className="space-y-2">
              {Object.values(hifzRecords)
                .filter((r) => r.nextReviewAt !== null && r.nextReviewAt <= Date.now())
                .slice(0, 4)
                .map((rec) => {
                  const s = INITIAL_SURAHS_CATALOG.find((item) => item.number === rec.surahNumber);
                  if (!s) return null;
                  return (
                    <button
                      key={rec.surahNumber}
                      type="button"
                      onClick={() => onOpenSurah(s.number)}
                      className="w-full p-3 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-between text-left transition-colors"
                    >
                      <div>
                        <p className="text-sm font-bold text-[var(--text-primary)]">
                          {s.number}. {s.nameUzbek}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] tabular-nums">
                          {rec.memorizedAyahs}/{s.ayahCount} oyat · Bosqich {rec.reviewStage + 1}
                        </p>
                      </div>
                      <span className="font-arabic-uthmani text-lg text-[var(--text-accent)]">
                        {s.nameArabic}
                      </span>
                    </button>
                  );
                })}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)] leading-relaxed py-2">
              Hozircha muddati yetgan muroja&apos;a surasi yo&apos;q. Hifz bo&apos;limidan yangi sura yoki oyat maqsadini belgilang.
            </p>
          )}
        </SurfaceCard>

        <SurfaceCard padding="md" className="flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--text-accent)]">Ta&apos;lim natijasi</p>
              <h3 className="text-sm font-bold text-[var(--text-primary)] mt-0.5">
                Qur&apos;on bilimi viktorinasi
              </h3>
            </div>
            <Award className="w-5 h-5 text-[var(--text-accent)]" />
          </div>

          <p className="text-sm text-[var(--text-secondary)]">
            {quizBestScore
              ? `Sizning eng yuqori natijangiz: ${quizBestScore}`
              : "Hali viktorina ishlanmagan. Tajvid qoidalari va 114 sura nomlari bo'yicha bilimingizni sinab ko'ring."}
          </p>

          <button
            type="button"
            onClick={() => onNavigateHub('tajwid_quiz')}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] self-start transition-colors"
          >
            Tajvid va Viktorinaga o&apos;tish
          </button>
        </SurfaceCard>
      </div>
    </div>
  );
};
