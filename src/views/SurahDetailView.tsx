/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Surah Detail & Synchronized Ayah Listening View
 */

import React, { useEffect, useState, useRef } from 'react';
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  Copy,
  Check,
  Volume2,
  BookOpen,
} from 'lucide-react';
import { Surah, Ayah } from '../types/quran';
import {
  getSurahByNumber,
  getAyahsForSurahNumber,
  toggleBookmark,
  isAyahBookmarked,
} from '../services/storageService';
import { useAudio } from '../context/AudioContext';
import { useTheme } from '../context/ThemeContext';
import { SurfaceCard, LoadingSkeleton } from '../components/ui/DesignPrimitives';
import { triggerHaptic } from '../design-system/motion';

interface SurahDetailViewProps {
  surahNumber: number;
  onBack: () => void;
  onOpenSurah: (num: number) => void;
  onOpenInMushaf?: (num: number) => void;
}

export const SurahDetailView: React.FC<SurahDetailViewProps> = ({
  surahNumber,
  onBack,
  onOpenSurah,
  onOpenInMushaf,
}) => {
  const [surah, setSurah] = useState<Surah | null>(null);
  const [ayahs, setAyahs] = useState<Ayah[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedAyah, setCopiedAyah] = useState<number | null>(null);

  const {
    currentSurah,
    isPlaying,
    activeAyahNumber,
    playSurah,
    togglePlay,
    seekToAyah,
  } = useAudio();

  const {
    fontSize,
    arabicFont,
    showTranslation,
    showTransliteration,
    autoScroll,
    setAutoScroll,
  } = useTheme();

  const ayahRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([getSurahByNumber(surahNumber), getAyahsForSurahNumber(surahNumber)]).then(
      ([s, list]) => {
        if (active) {
          setSurah(s);
          setAyahs(list);
          setLoading(false);
        }
      }
    );
    return () => {
      active = false;
    };
  }, [surahNumber]);

  useEffect(() => {
    if (
      autoScroll &&
      currentSurah?.number === surahNumber &&
      activeAyahNumber &&
      ayahRefs.current[activeAyahNumber]
    ) {
      ayahRefs.current[activeAyahNumber]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeAyahNumber, autoScroll, currentSurah?.number, surahNumber]);

  if (loading || !surah) {
    return (
      <div className="max-w-4xl mx-auto py-8">
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  const isCurrentPlaying = currentSurah?.number === surah.number && isPlaying;
  const fontClass =
    arabicFont === 'scheherazade'
      ? 'font-arabic-scheherazade'
      : arabicFont === 'naskh'
      ? 'font-arabic-naskh'
      : 'font-arabic-uthmani';

  const fontSizeClass =
    fontSize === 'normal'
      ? 'text-2xl sm:text-3xl leading-[2.35]'
      : fontSize === 'large'
      ? 'text-3xl sm:text-4xl leading-[2.45]'
      : 'text-4xl sm:text-5xl leading-[2.55]';

  const handleCopy = (ayah: Ayah) => {
    const text = `${ayah.textArabic}\n${ayah.textUzbek || ''}\n(${surah.nameUzbek} surasi, ${ayah.ayahNumber}-oyat)`;
    navigator.clipboard.writeText(text);
    setCopiedAyah(ayah.ayahNumber);
    triggerHaptic('light');
    setTimeout(() => setCopiedAyah(null), 1800);
  };

  const handleAyahClick = (ayah: Ayah) => {
    if (currentSurah?.number !== surah.number) {
      playSurah(surah, ayah.ayahNumber);
    } else {
      seekToAyah(ayah.ayahNumber);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-32">
      {/* Top Breadcrumb & Prev/Next Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[42px] px-3.5 rounded-xl surface-card hover:border-[var(--border-strong)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 tactile-press"
        >
          <ChevronLeft className="w-4 h-4 text-[var(--text-accent)]" />
          <span>Suralar ro'yxati</span>
        </button>

        <div className="flex items-center gap-2">
          {surahNumber > 1 && (
            <button
              type="button"
              onClick={() => onOpenSurah(surahNumber - 1)}
              aria-label="Oldingi sura"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <span className="text-xs font-mono tabular-nums text-[var(--text-accent)] px-1">
            {surah.number} / 114
          </span>
          {surahNumber < 114 && (
            <button
              type="button"
              onClick={() => onOpenSurah(surahNumber + 1)}
              aria-label="Keyingi sura"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Editorial Surah Hero Plate */}
      <SurfaceCard elevated padding="lg" className="text-center space-y-4">
        <p className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
          {surah.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'} · {surah.ayahCount} oyat ·{' '}
          {surah.juzNumbers.join(', ')}-juz ·{' '}
          <span className={surah.audioUrl ? 'text-[var(--state-success)]' : ''}>
            {surah.audioUrl ? 'Odiljon Qori audiosi tayyor' : 'Audio kutilmoqda'}
          </span>
        </p>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
          {surah.number}. {surah.nameUzbek}
        </h1>

        <p className="font-arabic-uthmani text-4xl sm:text-5xl text-[var(--text-accent)] leading-relaxed">
          {surah.nameArabic}
        </p>

        <p className="text-sm text-[var(--text-muted)]">
          {surah.nameTransliteration} — «{surah.nameMeaning}»
        </p>

        <div className="pt-3 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              if (currentSurah?.number === surah.number) togglePlay();
              else playSurah(surah);
            }}
            className="min-h-[44px] px-6 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-bold inline-flex items-center gap-2 tactile-press"
          >
            {isCurrentPlaying ? (
              <>
                <Pause className="w-4 h-4 fill-current" />
                <span>To'xtatish</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Tilovatni tinglash</span>
              </>
            )}
          </button>

          {onOpenInMushaf && (
            <button
              type="button"
              onClick={() => onOpenInMushaf(surah.number)}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 transition-colors"
            >
              <BookOpen className="w-4 h-4 text-[var(--text-accent)]" />
              <span>Mushafda o'qish</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoScroll(!autoScroll)}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold transition-colors ${
              autoScroll
                ? 'bg-[var(--accent-primary-soft)] border-[var(--border-strong)] text-[var(--text-accent)]'
                : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--text-muted)]'
            }`}
          >
            Avto-siljish: {autoScroll ? 'Yoqilgan' : "O'chirilgan"}
          </button>
        </div>
      </SurfaceCard>

      {/* Bismillah */}
      {surah.number !== 9 && surah.number !== 1 && (
        <div className="text-center py-5 border-b border-[var(--border-subtle)]">
          <p className="font-arabic-uthmani text-3xl text-[var(--text-accent)] leading-relaxed">
            بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Mehribon va rahmli Alloh nomi bilan boshlayman
          </p>
        </div>
      )}

      {/* Synchronized Ayah Stream */}
      <SurfaceCard padding="none" className="divide-y divide-[var(--border-subtle)] overflow-hidden">
        {ayahs.map((ayah) => {
          const isActive =
            currentSurah?.number === surah.number && activeAyahNumber === ayah.ayahNumber;
          const bookmarked = isAyahBookmarked(surah.number, ayah.ayahNumber);

          return (
            <div
              key={ayah.id}
              ref={(el) => {
                ayahRefs.current[ayah.ayahNumber] = el;
              }}
              onClick={() => handleAyahClick(ayah)}
              className={`px-5 sm:px-8 py-6 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--accent-primary-soft)]'
                  : 'hover:bg-[var(--bg-surface-hover)]/60'
              }`}
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                  <span className="font-bold text-[var(--text-accent)]">
                    {surah.number}:{ayah.ayahNumber}
                  </span>
                  {isActive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[var(--text-accent)] inline-flex items-center gap-1">
                        <Volume2 className="w-3.5 h-3.5" />
                        Tilovat qilinmoqda
                      </span>
                    </>
                  )}
                  {ayah.timestampStatus === 'verified' && !isActive && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--state-success)]">Sinxronlangan</span>
                    </>
                  )}
                </div>

                <div
                  className="flex items-center gap-1"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleCopy(ayah)}
                    aria-label="Nusxa olish"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] transition-colors"
                  >
                    {copiedAyah === ayah.ayahNumber ? (
                      <Check className="w-4 h-4 text-[var(--state-success)]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      toggleBookmark({
                        surahNumber: surah.number,
                        ayahNumber: ayah.ayahNumber,
                        surahName: surah.nameUzbek,
                        textArabic: ayah.textArabic,
                        textUzbek: ayah.textUzbek,
                        timestampMs: ayah.startMs || 0,
                      });
                      setAyahs([...ayahs]);
                    }}
                    aria-label="Sevimlilarga qo'shish"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-accent)] hover:bg-[var(--bg-surface-muted)] transition-colors"
                  >
                    <Bookmark
                      className={`w-4 h-4 ${
                        bookmarked
                          ? 'fill-[var(--accent-primary)] text-[var(--accent-primary)]'
                          : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              <p
                className={`${fontClass} ${fontSizeClass} text-[var(--text-primary)] text-right dir-rtl select-text mb-4`}
              >
                {ayah.textArabic}
                <span className="inline-block mx-2 font-sans text-sm text-[var(--text-accent)] align-middle tabular-nums">
                  ﴿{ayah.ayahNumber}﴾
                </span>
              </p>

              {showTransliteration && ayah.transliteration && (
                <p className="text-xs sm:text-sm italic text-[var(--text-accent)] mb-2 select-text">
                  {ayah.transliteration}
                </p>
              )}

              {showTranslation && ayah.textUzbek && (
                <p className="text-sm sm:text-[15px] text-[var(--text-secondary)] leading-[1.75] max-w-2xl select-text">
                  {ayah.textUzbek}
                </p>
              )}
            </div>
          );
        })}
      </SurfaceCard>
    </div>
  );
};
