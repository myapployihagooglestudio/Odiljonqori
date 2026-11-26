/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Islamic Ecosystem Hub
 * Composes distinct, deeply engineered modules:
 *  1. Hifz & Spaced-Repetition Muroja'a Studio
 *  2. Tactile Dhikr Counter
 *  3. Tajwid & Quran Knowledge Studio (CMS-synced lessons + Quiz)
 *  4. Authentic Dua & Hadith Library (categorized & searchable)
 *  5. Real Astronomical Prayer Times & Qibla (explicit location + admin override protection)
 *  6. Live Server-Side AI Quran Study Assistant (@google/genai)
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  RotateCcw,
  BookOpen,
  Award,
  HeartHandshake,
  Search,
} from 'lucide-react';
import { INITIAL_SURAHS_CATALOG } from '../data/surahsCatalog';
import {
  DHIKR_PRESETS,
  AUTHENTIC_DUAS,
  AUTHENTIC_HADITHS,
  TAJWID_RULES,
} from '../data/islamicEcosystemData';
import { fetchEducationLessons } from '../services/cmsService';
import type { EducationLesson } from '../types/quran';
import {
  SurfaceCard,
  SegmentedControl,
} from '../components/ui/DesignPrimitives';
import { triggerHaptic } from '../design-system/motion';
import { HifzStudioPanel } from '../components/hub/HifzStudioPanel';
import { PrayerQiblaPanel } from '../components/hub/PrayerQiblaPanel';
import { AiQuranAssistantPanel } from '../components/hub/AiQuranAssistantPanel';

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

export const IslamicHubView: React.FC<IslamicHubViewProps> = ({
  initialSection = 'hifz',
  onOpenSurah,
}) => {
  const [section, setSection] = useState<HubSectionId>(initialSection);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  /* ---------------- 1. DHIKR COUNTER STATE ---------------- */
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

  /* ---------------- 2. TAJWID CMS LESSONS + QURAN QUIZ ---------------- */
  const [cmsLessons, setCmsLessons] = useState<EducationLesson[]>(() =>
    TAJWID_RULES.map((r) => ({
      id: r.id,
      category: 'tajwid',
      title: r.title,
      arabicTitle: r.arabicTitle,
      letters: r.letters,
      summary: r.summary,
      exampleArabic: r.exampleArabic,
      exampleNote: r.exampleNote,
      isPublished: true,
      updatedAt: '',
    }))
  );

  useEffect(() => {
    fetchEducationLessons().then((loaded) => {
      if (loaded.length > 0) {
        setCmsLessons(loaded.filter((l) => l.isPublished));
      }
    });
  }, []);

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

  /* ---------------- 3. DUA & HADITH SEARCH/FILTER ---------------- */
  const [duaCategory, setDuaCategory] = useState<string>('Barchasi');
  const [duaSearch, setDuaSearch] = useState('');

  const filteredDuas = useMemo(() => {
    return AUTHENTIC_DUAS.filter((d) => {
      if (duaCategory !== 'Barchasi' && d.category !== duaCategory) return false;
      if (duaSearch.trim()) {
        const q = duaSearch.toLowerCase().trim();
        return (
          d.title.toLowerCase().includes(q) ||
          d.translation.toLowerCase().includes(q) ||
          d.source.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [duaCategory, duaSearch]);

  const handleFinishQuizQuestion = () => {
    const nextIdx = quizIndex + 1;
    if (nextIdx >= quizQuestions.length) {
      try {
        localStorage.setItem(
          'odiljon_quiz_best_score',
          `${quizScore} / ${quizQuestions.length}`
        );
      } catch {}
    }
    setQuizSelected(null);
    setQuizIndex(nextIdx);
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
          Oyatma-oyat hifz rejasi, taktil tasbeh, tajvid studiyasi, sahih duolar, aniq namoz vaqtlari va AI Qur&apos;on yordamchisi.
        </p>
      </div>

      {/* Section Switcher */}
      <SegmentedControl
        layoutId="hub-section-tabs"
        value={section}
        onChange={setSection}
        options={[
          { id: 'hifz', label: "Hifz va Muroja'a" },
          { id: 'prayer_qibla', label: 'Namoz va Qibla' },
          { id: 'ai_assistant', label: 'AI Yordamchi' },
          { id: 'tajwid_quiz', label: 'Tajvid va Viktorina' },
          { id: 'dhikr', label: 'Zikr' },
          { id: 'dua_hadith', label: 'Duo va Hadis' },
        ]}
      />

      {/* ==================== SECTION 1: HIFZ & MUROJA'A ==================== */}
      {section === 'hifz' && <HifzStudioPanel onOpenSurah={onOpenSurah} />}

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
          {/* Tajwid Rules Reference (CMS-Synced) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Tajvid va Qur&apos;on Ta&apos;limi Darslari
              </h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                {cmsLessons.length} ta dars
              </span>
            </div>
            <div className="space-y-3">
              {cmsLessons.map((rule) => (
                <SurfaceCard key={rule.id} padding="md" className="space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-base font-bold text-[var(--text-primary)]">
                        {rule.title}
                      </h3>
                      {rule.letters && (
                        <p className="text-xs text-[var(--text-accent)] font-medium mt-0.5">
                          Harflari: {rule.letters}
                        </p>
                      )}
                    </div>
                    {rule.arabicTitle && (
                      <span className="font-arabic-uthmani text-xl text-[var(--text-accent)] shrink-0">
                        {rule.arabicTitle}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {rule.summary}
                  </p>
                  {(rule.exampleArabic || rule.exampleNote) && (
                    <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                      <span className="text-xs text-[var(--text-muted)]">{rule.exampleNote}</span>
                      {rule.exampleArabic && (
                        <span className="font-arabic-uthmani text-xl text-[var(--text-primary)] shrink-0">
                          {rule.exampleArabic}
                        </span>
                      )}
                    </div>
                  )}
                </SurfaceCard>
              ))}
            </div>
          </div>

          {/* Interactive Quran Surah Knowledge Quiz */}
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Qur&apos;on bilimi viktorinasi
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
                      onClick={handleFinishQuizQuestion}
                      className="w-full min-h-[44px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-bold tactile-press"
                    >
                      {quizIndex + 1 === quizQuestions.length ? 'Natijani ko‘rish' : 'Keyingi savol'}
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
                      Siz {quizQuestions.length} savoldan {quizScore} tasiga to&apos;g&apos;ri javob berdingiz.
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

      {/* ==================== SECTION 4: DUA & HADITH ==================== */}
      {section === 'dua_hadith' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-[var(--text-accent)]" />
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  Qur&apos;oniy va Nabaviy Duolar
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {['Barchasi', "Qur'oniy duo", 'Tonggi va kechki', 'Ilm va hidoyat'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setDuaCategory(cat)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                      duaCategory === cat
                        ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : 'surface-card text-[var(--text-secondary)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={duaSearch}
                    onChange={(e) => setDuaSearch(e.target.value)}
                    placeholder="Duo qidirish..."
                    className="min-h-[34px] pl-8 pr-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredDuas.map((dua) => (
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

      {/* ==================== SECTION 5: REAL PRAYER TIMES & QIBLA ==================== */}
      {section === 'prayer_qibla' && <PrayerQiblaPanel />}

      {/* ==================== SECTION 6: LIVE AI QURAN ASSISTANT ==================== */}
      {section === 'ai_assistant' && <AiQuranAssistantPanel />}
    </div>
  );
};
