/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — 2026 Architectural Bento Home Dashboard
 */

import React, { useEffect, useState, useMemo } from 'react';
import {
  Play,
  BookOpen,
  Headphones,
  Compass,
  Bookmark,
  Clock,
  ChevronRight,
  ChevronLeft,
  Check,
  GraduationCap,
  HeartHandshake,
  Sparkles,
  MessageSquare,
  MapPin,
} from 'lucide-react';
import { Surah, ListeningHistoryItem, Bookmark as BookmarkItem } from '../types/quran';
import {
  getAllSurahs,
  getListeningHistory,
  getBookmarks,
  getHifzRecords,
} from '../services/storageService';
import { useAudio } from '../context/AudioContext';
import { SurahCard } from '../components/surah/SurahCard';
import {
  SurfaceCard,
  SectionHeader,
  ProgressRing,
  LoadingSkeleton,
} from '../components/ui/DesignPrimitives';
import { BRAND_ASSETS } from '../design-system/tokens';
import { PrimaryRoute } from '../components/common/Header';
import { triggerHaptic } from '../design-system/motion';
import { DAILY_AYAHS, getDailyAyahIndex } from '../data/dailyAyahs';
import { resolvePrayerTimes, getNextPrayer } from '../utils/prayerTimes';
import { fetchPrayerOverrides } from '../services/cmsService';
import type { CalculationMethodId, MadhhabId, PrayerTimeOverride } from '../types/quran';

interface HomeViewProps {
  onNavigateTab: (tab: PrimaryRoute, subSection?: string) => void;
  onOpenSurah: (surahNumber: number) => void;
}

interface DailyGoalItem {
  id: string;
  label: string;
  target: string;
  done: boolean;
}

const DEFAULT_DAILY_GOALS: DailyGoalItem[] = [
  { id: 'morning_read', label: "Tonggi Qur'on mutolaasi", target: '1 sahifa', done: false },
  { id: 'surah_mulk', label: 'Mulk surasini tinglash', target: '67-sura', done: false },
  { id: 'daily_dhikr', label: 'Kunlik zikrlar (33×3)', target: '99 zikr', done: false },
  { id: 'hifz_review', label: "Muroja'a (takrorlash)", target: '10 daqiqa', done: false },
];

export const HomeView: React.FC<HomeViewProps> = ({ onNavigateTab, onOpenSurah }) => {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<ListeningHistoryItem[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [ayahIndex, setAyahIndex] = useState<number>(() => getDailyAyahIndex());
  const [adminOverrides, setAdminOverrides] = useState<Record<string, PrayerTimeOverride>>({});
  const [dailyGoals, setDailyGoals] = useState<DailyGoalItem[]>(() => {
    try {
      const todayKey = `odiljon_goals_${new Date().toISOString().slice(0, 10)}`;
      const saved = localStorage.getItem(todayKey);
      if (saved) return JSON.parse(saved);
    } catch {}
    return DEFAULT_DAILY_GOALS;
  });

  const { playSurah } = useAudio();

  useEffect(() => {
    let active = true;
    getAllSurahs()
      .then((list) => {
        if (active) {
          setSurahs(list);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    fetchPrayerOverrides().then((ov) => {
      if (active) setAdminOverrides(ov);
    });

    setHistory(getListeningHistory());
    setBookmarks(getBookmarks());

    return () => {
      active = false;
    };
  }, []);

  // Read explicitly selected user city for Prayer Times preview (NEVER auto-assume Tashkent!)
  const savedLocationSummary = useMemo(() => {
    try {
      const raw = localStorage.getItem('odiljon_prayer_location_v2');
      if (!raw) return null;
      const loc = JSON.parse(raw);
      if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') return null;
      const method = (localStorage.getItem('odiljon_prayer_method_v2') as CalculationMethodId) || 'uzbekistan';
      const madhhab: MadhhabId =
        localStorage.getItem('odiljon_prayer_madhhab_v2') === 'shafii' ? 'shafii' : 'hanafi';
      const resolved = resolvePrayerTimes({
        cityId: loc.cityId,
        date: new Date(),
        lat: loc.lat,
        lng: loc.lng,
        utcOffsetHours: typeof loc.utcOffsetHours === 'number' ? loc.utcOffsetHours : 5,
        method,
        madhhab,
        adminOverrides,
      });
      return {
        label: loc.label as string,
        next: getNextPrayer(resolved.times),
        isAdminOverride: resolved.isAdminOverride,
      };
    } catch {
      return null;
    }
  }, [adminOverrides]);

  const hifzStats = useMemo(() => {
    const records = Object.values(getHifzRecords());
    const memorizedSurahs = records.filter((r) => r.status === 'memorized').length;
    const dueCount = records.filter(
      (r) => r.status !== 'none' && r.nextReviewAt !== null && r.nextReviewAt <= Date.now()
    ).length;
    return { memorizedSurahs, dueCount };
  }, []);

  const toggleDailyGoal = (id: string) => {
    triggerHaptic('light');
    setDailyGoals((prev) => {
      const next = prev.map((g) => (g.id === id ? { ...g, done: !g.done } : g));
      try {
        const todayKey = `odiljon_goals_${new Date().toISOString().slice(0, 10)}`;
        localStorage.setItem(todayKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const dailyAyah = DAILY_AYAHS[ayahIndex];
  const lastListened = history[0];
  const lastSurah = lastListened
    ? surahs.find((s) => s.number === lastListened.surahNumber)
    : null;
  const audioAvailableCount = surahs.filter((s) => Boolean(s.audioUrl)).length;
  const completedGoalsCount = dailyGoals.filter((g) => g.done).length;
  const dailyGoalPercent = Math.round((completedGoalsCount / dailyGoals.length) * 100);
  const hifzPercent = Math.round((hifzStats.memorizedSurahs / 114) * 100);

  const featuredNumbers = [1, 36, 55, 67, 112, 114];
  const featuredSurahs = surahs.filter((s) => featuredNumbers.includes(s.number));

  return (
    <div className="space-y-10 pb-28">
      {/* 1. Editorial Hero Composition */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8 relative rounded-3xl overflow-hidden border border-[var(--border-default)] min-h-[340px] sm:min-h-[380px] flex flex-col justify-between p-6 sm:p-10 shadow-[var(--shadow-elevated)]">
          <img
            src={BRAND_ASSETS.heroSanctuary}
            alt="Odiljon Qori Qur'on mutolaa maskani"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#071A16]/95 via-[#071A16]/82 to-[#071A16]/40"
          />

          <div className="relative z-10 max-w-xl space-y-4">
            <p className="text-xs font-semibold tracking-wider text-[#D3B477]">
              ODILJON QORI · QUR&apos;ONI KARIM EKOTIZIMI
            </p>

            <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-extrabold tracking-tight text-[#F3EFE4] leading-[1.12]">
              Sokin mutolaa va mayin tilovat maskani
            </h1>

            <p className="font-arabic-uthmani text-2xl sm:text-[28px] text-[#D3B477] leading-relaxed text-right sm:text-left">
              وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا
            </p>

            <p className="text-sm text-[#C6D1CA] leading-relaxed max-w-lg">
              114 ta suraning Usmoniy xatdagi asl matni, o&apos;zbekcha ma&apos;nolar tarjimasi hamda Odiljon Qori tilovati bilan oyatma-oyat sinxronlashtirilgan mutolaa tajribasi.
            </p>
          </div>

          <div className="relative z-10 pt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab('reader')}
              className="px-5 py-3 min-h-[46px] rounded-xl bg-[#D3B477] text-[#071A16] font-bold text-sm inline-flex items-center gap-2 hover:bg-[#E2C892] tactile-press whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              <span>Mushafni ochish</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const target = lastSurah || surahs.find((s) => s.number === 1);
                if (target) playSurah(target, lastListened?.ayahNumber);
              }}
              className="px-5 py-3 min-h-[46px] rounded-xl bg-[#103B2E]/90 hover:bg-[#1D6650] text-[#F3EFE4] font-semibold text-sm border border-[#D3B477]/35 inline-flex items-center gap-2 tactile-press whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current text-[#D3B477]" />
              <span>
                {lastSurah ? `${lastSurah.nameUzbek} — davom etish` : 'Fotiha surasini tinglash'}
              </span>
            </button>
          </div>
        </div>

        {/* Right Companion Column: Odiljon Qori Continuation + Next Prayer Card */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <SurfaceCard elevated padding="md" className="flex-1 flex flex-col justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl overflow-hidden border border-[var(--border-default)] shrink-0 bg-[var(--bg-surface-muted)]">
                <img
                  src={BRAND_ASSETS.qariEmblem}
                  alt="Odiljon Qori"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-accent)]">Qori profili</p>
                <h2 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                  Odiljon Qori
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                  114 sura · <strong className="text-[var(--text-primary)]">{audioAvailableCount}</strong> ta audio yuklangan
                </p>
              </div>
            </div>

            {lastListened && lastSurah ? (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span className="truncate font-semibold text-[var(--text-primary)]">
                    {lastSurah.number}. {lastSurah.nameUzbek} ({lastListened.ayahNumber}-oyat)
                  </span>
                  <span className="tabular-nums font-semibold text-[var(--text-accent)] shrink-0">
                    {lastListened.percent}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-primary)] rounded-full transition-all"
                    style={{ width: `${Math.max(4, lastListened.percent)}%` }}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => playSurah(lastSurah, lastListened.ayahNumber)}
                    className="flex-1 min-h-[38px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center justify-center gap-1.5 tactile-press"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Davom etish</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSurah(lastSurah.number)}
                    className="min-h-[38px] px-3 rounded-xl border border-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Matn
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onNavigateTab('audio')}
                className="w-full min-h-[40px] rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Headphones className="w-4 h-4 text-[var(--text-accent)]" />
                <span>Audio kutubxonaga o&apos;tish</span>
              </button>
            )}
          </SurfaceCard>

          {/* Honest Next Prayer Card (Requires explicit user location choice) */}
          <SurfaceCard
            interactive
            padding="md"
            onClick={() => onNavigateTab('hub', 'prayer_qibla')}
            className="flex items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                <span>
                  {savedLocationSummary ? savedLocationSummary.label : 'Namoz vaqtlari'}
                </span>
              </p>
              {savedLocationSummary ? (
                <p className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  Keyingi: {savedLocationSummary.next.label} · {savedLocationSummary.next.time}
                </p>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Aniq vaqtlar uchun shahringizni tanlang
                </p>
              )}
              {savedLocationSummary && (
                <p className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {savedLocationSummary.next.remainingFormatted} qoldi
                </p>
              )}
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-accent)] shrink-0" />
          </SurfaceCard>
        </div>
      </section>

      {/* 2. Modular Bento Progress & Rotating Daily Ayah Tafakkur */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Daily Worship Goals Checklist */}
        <SurfaceCard padding="md" className="md:col-span-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[var(--text-accent)]">Kunlik maqsadlar</p>
              <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                Ibodat va mutolaa rejasi
              </h3>
            </div>
            <ProgressRing
              percent={dailyGoalPercent}
              size={52}
              strokeWidth={4}
              label={`${completedGoalsCount}/${dailyGoals.length}`}
            />
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {dailyGoals.map((goal) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => toggleDailyGoal(goal.id)}
                className="w-full py-2.5 min-h-[44px] flex items-center justify-between gap-3 text-left group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      goal.done
                        ? 'bg-[var(--accent-primary)] border-transparent text-[var(--text-on-accent)]'
                        : 'border-[var(--border-strong)] group-hover:border-[var(--accent-primary)]'
                    }`}
                  >
                    {goal.done && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                  </span>
                  <span
                    className={`text-sm truncate transition-colors ${
                      goal.done
                        ? 'line-through text-[var(--text-muted)]'
                        : 'text-[var(--text-primary)] font-medium'
                    }`}
                  >
                    {goal.label}
                  </span>
                </div>
                <span className="text-xs text-[var(--text-muted)] shrink-0 tabular-nums">
                  {goal.target}
                </span>
              </button>
            ))}
          </div>
        </SurfaceCard>

        {/* Rotating Daily Ayah & Tafakkur Sanctuary */}
        <SurfaceCard elevated padding="md" className="md:col-span-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--text-accent)] tabular-nums">
                Kunlik oyat va tafakkur · {dailyAyah.surahNameUzbek}, {dailyAyah.surahNumber}:{dailyAyah.ayahNumber}
              </p>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                {dailyAyah.reflectionTitle}
              </h3>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Oldingi oyat"
                onClick={() =>
                  setAyahIndex((idx) => (idx - 1 + DAILY_AYAHS.length) % DAILY_AYAHS.length)
                }
                className="w-8 h-8 rounded-lg bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Keyingi oyat"
                onClick={() => setAyahIndex((idx) => (idx + 1) % DAILY_AYAHS.length)}
                className="w-8 h-8 rounded-lg bg-[var(--bg-surface-muted)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <p className="font-arabic-uthmani text-2xl sm:text-[26px] text-[var(--text-primary)] leading-[2.1] text-right">
            {dailyAyah.arabic}
          </p>

          <div className="space-y-2">
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              «{dailyAyah.translationUzbek}»
            </p>
            <p className="text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)] italic">
              Tafakkur: {dailyAyah.reflectionPrompt}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenSurah(dailyAyah.surahNumber)}
            className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1 hover:opacity-80 self-start"
          >
            <span>{dailyAyah.surahNameUzbek} surasini ochish</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </SurfaceCard>

        {/* Hifz & Personal Library Snapshot */}
        <SurfaceCard padding="md" className="md:col-span-3 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-[var(--text-accent)]">Hifz & Muroja&apos;a</p>
              <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                Yodlash holati
              </h3>
            </div>
            <ProgressRing percent={hifzPercent} size={50} strokeWidth={4} />
          </div>

          <div className="space-y-2.5 text-xs text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)] tabular-nums">
            <div className="flex items-center justify-between">
              <span>Yodlangan suralar</span>
              <span className="font-bold text-[var(--text-primary)]">
                {hifzStats.memorizedSurahs} / 114
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Bugungi muroja&apos;a</span>
              <span className="font-bold text-[var(--state-warning)]">
                {hifzStats.dueCount} ta sura
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Sevimli oyatlar</span>
              <span className="font-bold text-[var(--text-primary)]">
                {bookmarks.length} ta
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('hub', 'hifz')}
            className="w-full min-h-[40px] rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
          >
            Hifz studiyasini ochish
          </button>
        </SurfaceCard>
      </section>

      {/* 3. Islamic Learning & Worship Quick Shortcuts (5 distinct ecosystem portals) */}
      <section className="space-y-4">
        <SectionHeader
          eyebrow="Ekotizim bo'limlari"
          title="Ilm, zikr, namoz va AI yordamchi"
          actionLabel="Barcha bo'limlar"
          onAction={() => onNavigateTab('hub')}
        />

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            {
              title: "Hifz va Muroja'a",
              desc: 'Oyatma-oyat yodlash rejasi',
              icon: GraduationCap,
              route: 'hub' as PrimaryRoute,
              sub: 'hifz',
            },
            {
              title: 'Namoz va Qibla',
              desc: 'Aniq jadval va yo‘nalish',
              icon: Compass,
              route: 'hub' as PrimaryRoute,
              sub: 'prayer_qibla',
            },
            {
              title: 'AI Yordamchi',
              desc: "Qur'on va tajvid savol-javob",
              icon: MessageSquare,
              route: 'hub' as PrimaryRoute,
              sub: 'ai_assistant',
            },
            {
              title: 'Zikr Hisoblagich',
              desc: 'Taktil tasbeh va kunlik hisob',
              icon: Sparkles,
              route: 'hub' as PrimaryRoute,
              sub: 'dhikr',
            },
            {
              title: 'Duo va Hadislar',
              desc: 'Sahih manbali duolar',
              icon: HeartHandshake,
              route: 'hub' as PrimaryRoute,
              sub: 'dua_hadith',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <SurfaceCard
                key={item.title}
                interactive
                padding="md"
                onClick={() => onNavigateTab(item.route, item.sub)}
                className="flex flex-col justify-between gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{item.title}</h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">{item.desc}</p>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      </section>

      {/* 4. Featured Surahs Grid */}
      <section className="space-y-5">
        <SectionHeader
          eyebrow="Tanlangan suralar"
          title="Ko'p tilovat qilinadigan suralar"
          subtitle="Fotiha, Yosin, Rahmon, Mulk va Qisqa suralarga tezkor kirish"
          actionLabel="Barcha 114 sura"
          onAction={() => onNavigateTab('quran')}
        />

        {loading ? (
          <LoadingSkeleton rows={6} grid />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredSurahs.map((surah) => (
              <SurahCard
                key={surah.id}
                surah={surah}
                onRead={(num) => onOpenSurah(num)}
                onListen={(s) => playSurah(s)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 5. Recent History & Bookmarks Quick Row */}
      {(history.length > 0 || bookmarks.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-4 border-t border-[var(--border-subtle)]">
          <SurfaceCard padding="md" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Clock className="w-4 h-4 text-[var(--text-accent)]" />
                <span>So&apos;nggi tinglash tarixi</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('history')}
                className="text-xs font-semibold text-[var(--text-accent)]"
              >
                Barchasi
              </button>
            </div>
            {history.slice(0, 3).length > 0 ? (
              <div className="divide-y divide-[var(--border-subtle)]">
                {history.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenSurah(item.surahNumber)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-85"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {item.surahNumber}. {item.surahName}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        {item.ayahNumber}-oyat · {item.percent}%
                      </p>
                    </div>
                    <span className="font-arabic-uthmani text-lg text-[var(--text-accent)] shrink-0">
                      {item.surahNameArabic}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)] py-3">
                Hozircha tinglash tarixi mavjud emas.
              </p>
            )}
          </SurfaceCard>

          <SurfaceCard padding="md" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Bookmark className="w-4 h-4 text-[var(--text-accent)]" />
                <span>Sevimli oyatlar</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('favorites')}
                className="text-xs font-semibold text-[var(--text-accent)]"
              >
                Barchasi
              </button>
            </div>
            {bookmarks.slice(0, 3).length > 0 ? (
              <div className="divide-y divide-[var(--border-subtle)]">
                {bookmarks.slice(0, 3).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onOpenSurah(b.surahNumber)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:opacity-85"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {b.surahName} · {b.surahNumber}:{b.ayahNumber}
                      </p>
                      {b.textUzbek && (
                        <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                          {b.textUzbek}
                        </p>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)] py-3">
                Sevimli oyatlaringizni xatcho&apos;p orqali saqlang.
              </p>
            )}
          </SurfaceCard>
        </section>
      )}
    </div>
  );
};
