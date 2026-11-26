/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Islamic Ecosystem Hub (Hifz, Muroja'a, Dhikr, Tajwid, Quiz, Dua, Hadith, Prayer & Qibla, AI Foundation)
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  RotateCcw,
  Compass,
  BookOpen,
  Sparkles,
  Check,
  MapPin,
  Clock,
  RefreshCw,
  Award,
  HeartHandshake,
  MessageSquare,
} from 'lucide-react';
import { INITIAL_SURAHS_CATALOG } from '../data/surahsCatalog';
import {
  DHIKR_PRESETS,
  AUTHENTIC_DUAS,
  AUTHENTIC_HADITHS,
  TAJWID_RULES,
} from '../data/islamicEcosystemData';
import {
  SurfaceCard,
  SegmentedControl,
  ProgressRing,
} from '../components/ui/DesignPrimitives';
import { triggerHaptic } from '../design-system/motion';

export type HubSectionId =
  | 'hifz'
  | 'dhikr'
  | 'tajwid_quiz'
  | 'dua_hadith'
  | 'prayer_qibla'
  | 'ai_assistant';

interface IslamicHubViewProps {
  initialSection?: HubSectionId;
  onOpenSurah: (surahNumber: number) => void;
}

type HifzStatus = 'none' | 'review' | 'memorized';

const KAABA_LAT = 21.4225;
const KAABA_LNG = 39.8262;

function calculateQiblaBearing(lat: number, lng: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat);
  const phi2 = toRad(KAABA_LAT);
  const deltaLambda = toRad(KAABA_LNG - lng);
  const y = Math.sin(deltaLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
  return Math.round((toDeg(Math.atan2(y, x)) + 360) % 360);
}

export const IslamicHubView: React.FC<IslamicHubViewProps> = ({
  initialSection = 'hifz',
  onOpenSurah,
}) => {
  const [section, setSection] = useState<HubSectionId>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  /* ---------------- 1. HIFZ & MUROJA'A STATE ---------------- */
  const [hifzMap, setHifzMap] = useState<Record<number, HifzStatus>>(() => {
    try {
      const saved = localStorage.getItem('odiljon_hifz_status_map');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const [hifzFilter, setHifzFilter] = useState<'juz30' | 'all' | 'memorized' | 'review'>('juz30');

  const cycleHifzStatus = (surahNumber: number) => {
    triggerHaptic('light');
    setHifzMap((prev) => {
      const current = prev[surahNumber] || 'none';
      const next: HifzStatus =
        current === 'none' ? 'review' : current === 'review' ? 'memorized' : 'none';
      const updated = { ...prev, [surahNumber]: next };
      try {
        localStorage.setItem('odiljon_hifz_status_map', JSON.stringify(updated));
        const memorizedIds = Object.entries(updated)
          .filter(([, st]) => st === 'memorized')
          .map(([k]) => Number(k));
        localStorage.setItem('odiljon_hifz_surahs', JSON.stringify(memorizedIds));
      } catch {}
      return updated;
    });
  };

  const memorizedCount = Object.values(hifzMap).filter((v) => v === 'memorized').length;
  const reviewCount = Object.values(hifzMap).filter((v) => v === 'review').length;

  const visibleHifzSurahs = useMemo(() => {
    return INITIAL_SURAHS_CATALOG.filter((s) => {
      const st = hifzMap[s.number] || 'none';
      if (hifzFilter === 'juz30') return s.number >= 78;
      if (hifzFilter === 'memorized') return st === 'memorized';
      if (hifzFilter === 'review') return st === 'review';
      return true;
    });
  }, [hifzMap, hifzFilter]);

  /* ---------------- 2. DHIKR COUNTER STATE ---------------- */
  const [selectedDhikrId, setSelectedDhikrId] = useState<string>(DHIKR_PRESETS[0].id);
  const [dhikrCount, setDhikrCount] = useState<number>(0);
  const [dhikrTarget, setDhikrTarget] = useState<number>(33);
  const [dailyDhikrTotal, setDailyDhikrTotal] = useState<number>(() => {
    try {
      const key = `odiljon_dhikr_${new Date().toISOString().slice(0, 10)}`;
      return Number(localStorage.getItem(key) || '0');
    } catch {
      return 0;
    }
  });

  const activeDhikr = DHIKR_PRESETS.find((d) => d.id === selectedDhikrId) || DHIKR_PRESETS[0];

  const handleDhikrTap = () => {
    const next = dhikrCount + 1;
    setDhikrCount(next);
    if (dhikrTarget > 0 && next === dhikrTarget) {
      triggerHaptic('success');
    } else {
      triggerHaptic('light');
    }
    setDailyDhikrTotal((prev) => {
      const updated = prev + 1;
      try {
        const key = `odiljon_dhikr_${new Date().toISOString().slice(0, 10)}`;
        localStorage.setItem(key, String(updated));
      } catch {}
      return updated;
    });
  };

  /* ---------------- 3. QURAN QUIZ (GENERATED FROM REAL 114 CATALOG) ---------------- */
  const quizQuestions = useMemo(() => {
    const picks = [1, 2, 18, 36, 55, 67, 108, 112];
    return picks.map((num) => {
      const target = INITIAL_SURAHS_CATALOG.find((s) => s.number === num)!;
      const distractors = INITIAL_SURAHS_CATALOG.filter(
        (s) => s.number !== num && s.nameMeaning !== target.nameMeaning
      )
        .slice((num * 3) % 30, ((num * 3) % 30) + 3)
        .map((s) => s.nameMeaning);
      const options = [target.nameMeaning, ...distractors].sort((a, b) => a.localeCompare(b));
      return {
        surah: target,
        question: `«${target.nameUzbek}» (${target.number}-sura) nomining o'zbekcha ma'nosi nima?`,
        correct: target.nameMeaning,
        options,
      };
    });
  }, []);

  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelected, setQuizSelected] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);

  /* ---------------- 4. QIBLA & PRAYER LOCATION STATE ---------------- */
  // Default: Toshkent, O'zbekiston (41.2995° N, 69.2401° E -> Qibla ~240° SW)
  const [coords, setCoords] = useState<{ lat: number; lng: number; label: string }>({
    lat: 41.2995,
    lng: 69.2401,
    label: "Toshkent, O'zbekiston (standart)",
  });
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);

  const qiblaBearing = useMemo(
    () => calculateQiblaBearing(coords.lat, coords.lng),
    [coords.lat, coords.lng]
  );

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setGeoNotice("Brauzeringizda geolokatsiya qo'llab-quvvatlanmaydi.");
      return;
    }
    setGeoLoading(true);
    setGeoNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
          label: `Joriy joylashuv (${pos.coords.latitude.toFixed(2)}°N, ${pos.coords.longitude.toFixed(2)}°E)`,
        });
        setGeoLoading(false);
      },
      () => {
        setGeoNotice("Joylashuvga ruxsat berilmadi. Toshkent koordinatalari saqlab qolindi.");
        setGeoLoading(false);
      },
      { timeout: 8000 }
    );
  };

  return (
    <div className="space-y-6 pb-28">
      {/* Page Header */}
      <div className="space-y-1">
        <p className="text-xs font-semibold text-[var(--text-accent)]">
          ODILJON QORI · ISLOMIY EKOTIZIM
        </p>
        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Ilm, Hifz va Kundalik Ibodat
        </h1>
        <p className="text-sm text-[var(--text-muted)] max-w-2xl">
          Yodlash nazorati, zikr hisoblagich, tajvid qoidalari, sahih duolar va Qibla yo'nalishi — barchasi bir makonda.
        </p>
      </div>

      {/* Section Switcher */}
      <SegmentedControl
        layoutId="hub-section-tabs"
        value={section}
        onChange={setSection}
        options={[
          { id: 'hifz', label: "Hifz va Muroja'a" },
          { id: 'dhikr', label: 'Zikr' },
          { id: 'tajwid_quiz', label: 'Tajvid va Viktorina' },
          { id: 'dua_hadith', label: 'Duo va Hadis' },
          { id: 'prayer_qibla', label: 'Namoz va Qibla' },
          { id: 'ai_assistant', label: 'AI Yordamchi' },
        ]}
      />

      {/* ==================== SECTION 1: HIFZ & MUROJA'A ==================== */}
      {section === 'hifz' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <SurfaceCard padding="md" className="flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[var(--text-muted)]">Umumiy yodlash</p>
                <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1">
                  {memorizedCount} / 114
                </p>
                <p className="text-xs text-[var(--text-accent)] mt-0.5">Yodlangan suralar</p>
              </div>
              <ProgressRing percent={(memorizedCount / 114) * 100} size={62} />
            </SurfaceCard>

            <SurfaceCard padding="md" className="flex flex-col justify-between">
              <p className="text-xs text-[var(--text-muted)]">Muroja'a (takrorlashda)</p>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1">
                {reviewCount} ta sura
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Sura ustiga bosib holatini almashtiring
              </p>
            </SurfaceCard>

            <SurfaceCard padding="md" className="flex flex-col justify-between">
              <p className="text-xs text-[var(--text-muted)]">30-juz (Amma) holati</p>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1">
                {
                  INITIAL_SURAHS_CATALOG.filter(
                    (s) => s.number >= 78 && hifzMap[s.number] === 'memorized'
                  ).length
                }{' '}
                / 37
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Qisqa suralardan boshlash tavsiya etiladi
              </p>
            </SurfaceCard>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
              {(
                [
                  { id: 'juz30', label: '30-juz (37 sura)' },
                  { id: 'all', label: 'Barcha 114 sura' },
                  { id: 'review', label: `Muroja'ada (${reviewCount})` },
                  { id: 'memorized', label: `Yodlangan (${memorizedCount})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHifzFilter(f.id)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    hifzFilter === f.id
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Holat sikli: Belgilanmagan → Muroja'ada → Yodlangan
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {visibleHifzSurahs.map((surah) => {
              const st = hifzMap[surah.number] || 'none';
              return (
                <SurfaceCard
                  key={surah.number}
                  padding="sm"
                  className={`flex items-center justify-between gap-3 ${
                    st === 'memorized'
                      ? 'border-[var(--state-success)]/45'
                      : st === 'review'
                      ? 'border-[var(--border-strong)]'
                      : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono tabular-nums text-[var(--text-accent)] font-bold">
                        {surah.number}.
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenSurah(surah.number)}
                        className="text-sm font-bold text-[var(--text-primary)] hover:text-[var(--text-accent)] truncate text-left"
                      >
                        {surah.nameUzbek}
                      </button>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums mt-0.5">
                      {surah.ayahCount} oyat ·{' '}
                      <span
                        className={
                          st === 'memorized'
                            ? 'text-[var(--state-success)] font-semibold'
                            : st === 'review'
                            ? 'text-[var(--text-accent)] font-semibold'
                            : ''
                        }
                      >
                        {st === 'memorized'
                          ? 'Yodlangan'
                          : st === 'review'
                          ? "Muroja'ada"
                          : 'Rejada'}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => cycleHifzStatus(surah.number)}
                    aria-label={`${surah.nameUzbek} hifz holatini o'zgartirish`}
                    className={`min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center shrink-0 transition-colors tactile-press ${
                      st === 'memorized'
                        ? 'bg-[var(--state-success-bg)] border-[var(--state-success)]/40 text-[var(--state-success)]'
                        : st === 'review'
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--border-strong)] text-[var(--text-accent)]'
                        : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {st === 'memorized' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <GraduationCap className="w-4 h-4" />
                    )}
                  </button>
                </SurfaceCard>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== SECTION 2: DHIKR COUNTER ==================== */}
      {section === 'dhikr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Presets Column */}
          <SurfaceCard padding="none" className="lg:col-span-5 divide-y divide-[var(--border-subtle)] overflow-hidden">
            <div className="px-5 py-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Asosiy zikrlar</h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                Bugungi jami: <strong className="text-[var(--text-accent)]">{dailyDhikrTotal}</strong>
              </span>
            </div>
            {DHIKR_PRESETS.map((preset) => {
              const active = preset.id === activeDhikr.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedDhikrId(preset.id);
                    setDhikrTarget(preset.defaultTarget);
                    setDhikrCount(0);
                  }}
                  className={`w-full px-5 py-4 text-left transition-colors flex items-center justify-between gap-4 ${
                    active
                      ? 'bg-[var(--accent-primary-soft)]'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      {preset.transliteration}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{preset.uzbek}</p>
                  </div>
                  <span className="font-arabic-uthmani text-xl text-[var(--text-accent)] shrink-0">
                    {preset.arabic}
                  </span>
                </button>
              );
            })}
          </SurfaceCard>

          {/* Interactive Tactile Tasbih Canvas */}
          <SurfaceCard elevated padding="lg" className="lg:col-span-7 flex flex-col items-center text-center space-y-6">
            <div className="space-y-2 max-w-md">
              <p className="font-arabic-uthmani text-3xl sm:text-4xl text-[var(--text-accent)] leading-relaxed">
                {activeDhikr.arabic}
              </p>
              <p className="text-base font-bold text-[var(--text-primary)]">
                {activeDhikr.transliteration}
              </p>
              <p className="text-xs text-[var(--text-muted)]">{activeDhikr.uzbek}</p>
            </div>

            {/* Large Tactile Tap Button */}
            <button
              type="button"
              onClick={handleDhikrTap}
              aria-label="Zikr sanash"
              className="w-48 h-48 sm:w-56 sm:h-56 rounded-full bg-[var(--bg-surface-muted)] border-2 border-[var(--border-strong)] hover:bg-[var(--accent-primary-soft)] flex flex-col items-center justify-center gap-1 shadow-[var(--shadow-ambient-gold)] tactile-press select-none"
            >
              <span className="text-5xl sm:text-6xl font-extrabold tabular-nums text-[var(--text-primary)]">
                {dhikrCount}
              </span>
              <span className="text-xs font-medium text-[var(--text-accent)] tabular-nums">
                {dhikrTarget > 0 ? `Maqsad: ${dhikrTarget}` : 'Cheksiz hisob'}
              </span>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {[33, 99, 100, 0].map((target) => (
                <button
                  key={target}
                  type="button"
                  onClick={() => setDhikrTarget(target)}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                    dhikrTarget === target
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {target === 0 ? 'Cheksiz' : `${target} marta`}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setDhikrCount(0)}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Nolga qaytarish</span>
              </button>
            </div>
          </SurfaceCard>
        </div>
      )}

      {/* ==================== SECTION 3: TAJWID & QURAN QUIZ ==================== */}
      {section === 'tajwid_quiz' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Tajwid Rules Reference */}
          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Asosiy Tajvid qoidalari
            </h2>
            <div className="space-y-3">
              {TAJWID_RULES.map((rule) => (
                <SurfaceCard key={rule.id} padding="md" className="space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-bold text-[var(--text-primary)]">
                        {rule.title}
                      </h3>
                      <p className="text-xs text-[var(--text-accent)] font-medium mt-0.5">
                        Harflari: {rule.letters}
                      </p>
                    </div>
                    <span className="font-arabic-uthmani text-xl text-[var(--text-accent)] shrink-0">
                      {rule.arabicTitle}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {rule.summary}
                  </p>
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                    <span className="text-xs text-[var(--text-muted)]">{rule.exampleNote}</span>
                    <span className="font-arabic-uthmani text-xl text-[var(--text-primary)] shrink-0">
                      {rule.exampleArabic}
                    </span>
                  </div>
                </SurfaceCard>
              ))}
            </div>
          </div>

          {/* Interactive Quran Surah Knowledge Quiz */}
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Qur'on bilimi viktorinasi
            </h2>
            <SurfaceCard elevated padding="md" className="space-y-5">
              {quizIndex < quizQuestions.length ? (
                <>
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
                    <span>
                      Savol {quizIndex + 1} / {quizQuestions.length}
                    </span>
                    <span className="font-semibold text-[var(--text-accent)]">
                      Natija: {quizScore}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <p className="font-arabic-uthmani text-3xl text-[var(--text-accent)] text-center py-2">
                      {quizQuestions[quizIndex].surah.nameArabic}
                    </p>
                    <h3 className="text-base font-bold text-[var(--text-primary)] leading-snug">
                      {quizQuestions[quizIndex].question}
                    </h3>
                  </div>

                  <div className="space-y-2">
                    {quizQuestions[quizIndex].options.map((opt) => {
                      const answered = quizSelected !== null;
                      const isCorrect = opt === quizQuestions[quizIndex].correct;
                      const isChosen = opt === quizSelected;

                      let btnStyle =
                        'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]';
                      if (answered && isCorrect) {
                        btnStyle =
                          'bg-[var(--state-success-bg)] border-[var(--state-success)] text-[var(--state-success)] font-bold';
                      } else if (answered && isChosen && !isCorrect) {
                        btnStyle =
                          'bg-[var(--state-danger-bg)] border-[var(--state-danger)] text-[var(--state-danger)]';
                      }

                      return (
                        <button
                          key={opt}
                          type="button"
                          disabled={answered}
                          onClick={() => {
                            setQuizSelected(opt);
                            if (isCorrect) {
                              setQuizScore((s) => s + 1);
                              triggerHaptic('success');
                            } else {
                              triggerHaptic('light');
                            }
                          }}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-sm text-left transition-colors ${btnStyle}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {quizSelected !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuizSelected(null);
                        setQuizIndex((idx) => idx + 1);
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-bold tactile-press"
                    >
                      Keyingi savol
                    </button>
                  )}
                </>
              ) : (
                <div className="text-center py-6 space-y-4">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center">
                    <Award className="w-7 h-7" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-[var(--text-primary)]">
                      Viktorina yakunlandi
                    </h3>
                    <p className="text-sm text-[var(--text-muted)] mt-1 tabular-nums">
                      Siz {quizQuestions.length} savoldan {quizScore} tasiga to'g'ri javob berdingiz.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizIndex(0);
                      setQuizScore(0);
                      setQuizSelected(null);
                    }}
                    className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-bold"
                  >
                    Qaytadan boshlash
                  </button>
                </div>
              )}
            </SurfaceCard>
          </div>
        </div>
      )}

      {/* ==================== SECTION 4: DUA, HADITH & TAFSIR ==================== */}
      {section === 'dua_hadith' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-[var(--text-accent)]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Qur'oniy va Nabaviy Duolar
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {AUTHENTIC_DUAS.map((dua) => (
                <SurfaceCard key={dua.id} padding="md" className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                    <span className="font-semibold text-[var(--text-accent)]">{dua.category}</span>
                    <span>{dua.source}</span>
                  </div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">{dua.title}</h3>
                  <p className="font-arabic-uthmani text-2xl text-[var(--text-primary)] text-right leading-[2.1]">
                    {dua.arabic}
                  </p>
                  <p className="text-xs italic text-[var(--text-accent)]">{dua.transliteration}</p>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {dua.translation}
                  </p>
                </SurfaceCard>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[var(--text-accent)]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Sahih Hadislar Kutubxonasi
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {AUTHENTIC_HADITHS.map((hadith) => (
                <SurfaceCard key={hadith.id} padding="md" className="flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-[var(--text-accent)]">
                      {hadith.topic} · {hadith.source}
                    </p>
                    <p className="font-arabic-uthmani text-xl text-[var(--text-primary)] text-right leading-[2.1]">
                      {hadith.arabic}
                    </p>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed pt-3 border-t border-[var(--border-subtle)]">
                    «{hadith.translation}»
                  </p>
                </SurfaceCard>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== SECTION 5: PRAYER TIMES & QIBLA ==================== */}
      {section === 'prayer_qibla' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Qibla Bearing Card */}
          <SurfaceCard elevated padding="lg" className="lg:col-span-5 flex flex-col items-center text-center space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-accent)]">
                Ka'ba yo'nalishi (Qibla)
              </p>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">{coords.label}</h2>
            </div>

            {/* Precision Geometric Compass Dial */}
            <div className="relative w-52 h-52 rounded-full border-2 border-[var(--border-default)] bg-[var(--bg-surface-muted)] flex items-center justify-center">
              <span className="absolute top-2.5 text-[11px] font-bold text-[var(--text-muted)]">N</span>
              <span className="absolute right-3 text-[11px] font-bold text-[var(--text-muted)]">E</span>
              <span className="absolute bottom-2.5 text-[11px] font-bold text-[var(--text-muted)]">S</span>
              <span className="absolute left-3 text-[11px] font-bold text-[var(--text-muted)]">W</span>

              <div
                style={{ transform: `rotate(${qiblaBearing}deg)` }}
                className="w-1 h-32 relative transition-transform duration-500"
              >
                <div className="w-0 h-0 border-l-[8px] border-l-transparent border-r-[8px] border-r-transparent border-b-[18px] border-b-[var(--accent-primary)] absolute -top-2 left-1/2 -translate-x-1/2" />
                <div className="w-0.5 h-16 bg-[var(--accent-primary)] mx-auto mt-2" />
              </div>

              <div className="absolute w-16 h-16 rounded-full bg-[var(--bg-surface-elevated)] border border-[var(--border-default)] flex flex-col items-center justify-center">
                <span className="text-base font-extrabold tabular-nums text-[var(--text-primary)]">
                  {qiblaBearing}°
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestLocation}
              disabled={geoLoading}
              className="min-h-[42px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center gap-2 tactile-press disabled:opacity-60"
            >
              {geoLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <MapPin className="w-4 h-4" />
              )}
              <span>Joylashuvim bo'yicha aniqlash</span>
            </button>

            {geoNotice && <p className="text-xs text-[var(--text-muted)]">{geoNotice}</p>}
          </SurfaceCard>

          {/* Prayer Times Reference & Phase 02 Live Feed Notice */}
          <SurfaceCard padding="lg" className="lg:col-span-7 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[var(--text-accent)]">
                  Kunlik namoz vaqtlari
                </p>
                <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                  Toshkent vaqti (Hanafiy hisob asoslari)
                </h2>
              </div>
              <Clock className="w-5 h-5 text-[var(--text-accent)] shrink-0" />
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {[
                { name: 'Bomdod (Fajr)', desc: 'Tong otishidan quyosh chiqquncha' },
                { name: 'Peshin (Zuhr)', desc: 'Quyosh zavoldan og\'gandan boshlab' },
                { name: 'Asr', desc: 'Hanafiy mazhabi bo\'yicha ikki barobar soya' },
                { name: 'Shom (Mag\'rib)', desc: 'Quyosh botishi bilan' },
                { name: 'Xufton (Isho)', desc: 'Shafaq yo\'qolgandan so\'ng' },
              ].map((prayer) => (
                <div
                  key={prayer.name}
                  className="py-3.5 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">{prayer.name}</p>
                    <p className="text-xs text-[var(--text-muted)]">{prayer.desc}</p>
                  </div>
                  <span className="text-xs font-medium text-[var(--text-accent)] shrink-0">
                    2-bosqich jonli taqvim
                  </span>
                </div>
              ))}
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed pt-2 border-t border-[var(--border-subtle)]">
              Eslatma: 1-bosqich dizayn arxitekturasida soxta soatlar ko'rsatilmaydi. O'zbekiston Musulmonlari Idorasi va aniq astronomik API asosidagi jonli namoz vaqtlari 2-bosqichda ulanadi.
            </p>
          </SurfaceCard>
        </div>
      )}

      {/* ==================== SECTION 6: AI ISLAMIC ASSISTANT FOUNDATION ==================== */}
      {section === 'ai_assistant' && (
        <SurfaceCard elevated padding="lg" className="max-w-3xl mx-auto space-y-5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center shrink-0">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[var(--text-accent)]">
                2-bosqich moduli · Dizayn arxitekturasi
              </p>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">
                Islomiy Ilmiy Yordamchi (Tasdiqlangan manbalar asosida)
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed pt-1">
                Ushbu bo'limda Qur'on oyatlari, ishonchli tafsirlar va sahih hadislar asosida aniq manba ko'rsatib javob beradigan tizim ishga tushiriladi. 1-bosqich qoidalariga muvofiq, tasdiqlanmagan yoki soxta javoblar yaratilmaydi.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)]">
            {[
              {
                title: 'Manbali javoblar',
                desc: 'Har bir tushuntirish aniq sura, oyat va tafsir manbasi bilan beriladi.',
              },
              {
                title: 'Tajvid tahlili',
                desc: 'Sura va oyatlardagi qiroat qoidalarini bosqichma-bosqich tushuntirish.',
              },
              {
                title: 'Soxta fatvosiz',
                desc: 'Faqat tasdiqlangan ma\'rifiy kutubxona doirasida xolis izohlar.',
              },
            ].map((pillar) => (
              <div
                key={pillar.title}
                className="p-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] space-y-1"
              >
                <p className="text-sm font-bold text-[var(--text-primary)]">{pillar.title}</p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">{pillar.desc}</p>
              </div>
            ))}
          </div>
        </SurfaceCard>
      )}
    </div>
  );
};
