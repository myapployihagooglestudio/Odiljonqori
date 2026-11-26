/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — World-Class Quran Reader & Mushaf Sanctuary (Phase 01)
 * Zero clutter inside the Mushaf canvas; Uthmanic Arabic script is the absolute priority.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Bookmark,
  Volume2,
  Pause,
  SlidersHorizontal,
  Copy,
  Check,
  BookOpen,
} from 'lucide-react';
import { Surah, Ayah } from '../types/quran';
import {
  getAllSurahs,
  getAyahsForSurahNumber,
  toggleBookmark,
  isAyahBookmarked,
} from '../services/storageService';
import { useTheme, MushafSurfaceMode } from '../context/ThemeContext';
import { useAudio } from '../context/AudioContext';
import {
  SurfaceCard,
  SegmentedControl,
  BottomSheet,
  LoadingSkeleton,
} from '../components/ui/DesignPrimitives';
import { ARABIC_FONT_OPTIONS } from '../design-system/tokens';
import { triggerHaptic } from '../design-system/motion';

interface QuranReaderViewProps {
  initialSurahNumber?: number;
  onNavigateSurah: (num: number) => void;
}

export const QuranReaderView: React.FC<QuranReaderViewProps> = ({
  initialSurahNumber = 1,
  onNavigateSurah,
}) => {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [selectedSurahNumber, setSelectedSurahNumber] = useState<number>(initialSurahNumber);
  const [currentSurah, setCurrentSurah] = useState<Surah | null>(null);
  const [ayahs, setAyahs] = useState<Ayah[]>([]);
  const [loadingAyahs, setLoadingAyahs] = useState(true);
  const [mode, setMode] = useState<'mushaf' | 'verse_by_verse'>('mushaf');
  const [selectedAyah, setSelectedAyah] = useState<Ayah | null>(null);
  const [typographySheetOpen, setTypographySheetOpen] = useState(false);
  const [copiedAyah, setCopiedAyah] = useState<number | null>(null);

  const {
    fontSize,
    setFontSize,
    arabicFont,
    setArabicFont,
    showTranslation,
    setShowTranslation,
    showTransliteration,
    setShowTransliteration,
    autoScroll,
    setAutoScroll,
    mushafSurface,
    setMushafSurface,
  } = useTheme();

  const {
    playSurah,
    togglePlay,
    seekToAyah,
    currentSurah: playingSurah,
    isPlaying,
    activeAyahNumber,
  } = useAudio();

  const ayahRefs = useRef<Record<number, HTMLElement | null>>({});

  useEffect(() => {
    getAllSurahs().then(setSurahs);
  }, []);

  useEffect(() => {
    setSelectedSurahNumber(initialSurahNumber);
  }, [initialSurahNumber]);

  useEffect(() => {
    let active = true;
    const s = surahs.find((item) => item.number === selectedSurahNumber);
    if (s) {
      setCurrentSurah(s);
      setLoadingAyahs(true);
      getAyahsForSurahNumber(s.number).then((res) => {
        if (active) {
          setAyahs(res);
          setLoadingAyahs(false);
        }
      });
    }
    return () => {
      active = false;
    };
  }, [selectedSurahNumber, surahs]);

  // Auto-scroll to active Ayah during audio synchronization
  useEffect(() => {
    if (
      autoScroll &&
      playingSurah?.number === selectedSurahNumber &&
      activeAyahNumber &&
      ayahRefs.current[activeAyahNumber]
    ) {
      ayahRefs.current[activeAyahNumber]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeAyahNumber, autoScroll, playingSurah?.number, selectedSurahNumber]);

  const fontClass =
    arabicFont === 'scheherazade'
      ? 'font-arabic-scheherazade'
      : arabicFont === 'naskh'
      ? 'font-arabic-naskh'
      : 'font-arabic-uthmani';

  const fontSizeStyle =
    fontSize === 'normal'
      ? 'text-[26px] sm:text-[32px] leading-[2.45]'
      : fontSize === 'large'
      ? 'text-[32px] sm:text-[40px] leading-[2.55]'
      : 'text-[38px] sm:text-[48px] leading-[2.65]';

  // Mushaf Comfort Surface Palette (allows warm paper even in dark mode or OLED night reading)
  const mushafCanvasClasses =
    mushafSurface === 'warm-paper'
      ? 'bg-[#F8F4EA] text-[#11241E] border-[#D3B477]/45'
      : mushafSurface === 'emerald'
      ? 'bg-[#0B211B] text-[#F3EFE4] border-[#D3B477]/30'
      : mushafSurface === 'oled'
      ? 'bg-[#020403] text-[#F3EFE4] border-[#D3B477]/25'
      : 'bg-[var(--bg-mushaf)] text-[var(--text-primary)] border-[var(--border-default)]';

  const mushafMutedColor =
    mushafSurface === 'warm-paper'
      ? 'text-[#4B6158]'
      : mushafSurface === 'emerald' || mushafSurface === 'oled'
      ? 'text-[#9CB0A6]'
      : 'text-[var(--text-muted)]';

  const mushafGoldColor =
    mushafSurface === 'warm-paper' ? 'text-[#8C6826]' : 'text-[#D3B477]';

  const isThisSurahPlaying = playingSurah?.number === selectedSurahNumber && isPlaying;

  const handleCopyAyah = (ayah: Ayah) => {
    if (!currentSurah) return;
    const text = `${ayah.textArabic}\n${ayah.textUzbek || ''}\n(${currentSurah.nameUzbek} surasi, ${ayah.ayahNumber}-oyat)`;
    navigator.clipboard.writeText(text);
    setCopiedAyah(ayah.ayahNumber);
    triggerHaptic('light');
    setTimeout(() => setCopiedAyah(null), 1800);
  };

  const handleSelectSurah = (num: number) => {
    setSelectedSurahNumber(num);
    onNavigateSurah(num);
    setSelectedAyah(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-32">
      {/* Compact Quiet Reader Toolbar */}
      <SurfaceCard padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        {/* Surah Picker */}
        <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
          <BookOpen className="w-4 h-4 text-[var(--text-accent)] shrink-0" />
          <select
            aria-label="Surani tanlash"
            value={selectedSurahNumber}
            onChange={(e) => handleSelectSurah(Number(e.target.value))}
            className="min-h-[40px] max-w-full bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] rounded-xl px-3 text-sm font-semibold text-[var(--text-primary)] cursor-pointer truncate"
          >
            {surahs.map((s) => (
              <option key={s.number} value={s.number} className="bg-[var(--bg-surface-elevated)]">
                {s.number}. {s.nameUzbek} ({s.nameArabic})
              </option>
            ))}
          </select>
        </div>

        {/* Mushaf / Verse-by-Verse Switcher */}
        <SegmentedControl
          layoutId="reader-mode-switch"
          value={mode}
          onChange={setMode}
          options={[
            { id: 'mushaf', label: 'Mushaf' },
            { id: 'verse_by_verse', label: 'Oyatma-oyat' },
          ]}
        />

        {/* Audio & Typography Controls */}
        <div className="flex items-center gap-2">
          {currentSurah && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                if (playingSurah?.number === currentSurah.number) togglePlay();
                else playSurah(currentSurah);
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center gap-1.5 tactile-press whitespace-nowrap"
            >
              {isThisSurahPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>To'xtatish</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Tinglash</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setTypographySheetOpen(true)}
            aria-label="Shrift va mutolaa sozlamalari"
            className="min-w-[40px] min-h-[40px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4 text-[var(--text-accent)]" />
            <span className="hidden sm:inline">Ko'rinish</span>
          </button>
        </div>
      </SurfaceCard>

      {/* Main Sacred Reading Sanctuary */}
      {loadingAyahs || !currentSurah ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <section
          className={`rounded-3xl border px-5 sm:px-10 md:px-14 py-8 sm:py-12 transition-colors duration-200 shadow-[var(--shadow-elevated)] ${mushafCanvasClasses}`}
        >
          {/* Classical Archival Surah Plate */}
          <header className="text-center pb-8 mb-8 border-b border-current/10 space-y-2">
            <div className={`flex items-center justify-center gap-2 text-xs font-medium tabular-nums ${mushafMutedColor}`}>
              <span>{currentSurah.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'}</span>
              <span aria-hidden="true">·</span>
              <span>{currentSurah.number}-sura</span>
              <span aria-hidden="true">·</span>
              <span>{currentSurah.ayahCount} oyat</span>
              <span aria-hidden="true">·</span>
              <span>{currentSurah.startPage}-sahifa</span>
            </div>

            <h1 className={`font-arabic-uthmani text-4xl sm:text-5xl leading-relaxed ${mushafGoldColor}`}>
              {currentSurah.nameArabic}
            </h1>

            <p className="text-sm sm:text-base font-semibold">
              {currentSurah.nameUzbek}{' '}
              <span className={`font-normal ${mushafMutedColor}`}>
                — «{currentSurah.nameMeaning}»
              </span>
            </p>
          </header>

          {/* Bismillah (except Surah 9 At-Tawbah & Surah 1 where it is Ayah 1) */}
          {currentSurah.number !== 9 && currentSurah.number !== 1 && (
            <div className="text-center mb-10">
              <p className={`font-arabic-uthmani text-3xl sm:text-4xl leading-relaxed ${mushafGoldColor}`}>
                بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
              </p>
            </div>
          )}

          {/* Mode 1: Pure Uncluttered Mushaf Page Flow */}
          {mode === 'mushaf' ? (
            <div className="space-y-10">
              <div className="dir-rtl text-right">
                <p className={`${fontClass} ${fontSizeStyle} text-justify select-text`}>
                  {ayahs.map((ayah) => {
                    const isSyncedActive =
                      playingSurah?.number === currentSurah.number &&
                      activeAyahNumber === ayah.ayahNumber;
                    const isSelected = selectedAyah?.ayahNumber === ayah.ayahNumber;
                    return (
                      <span
                        key={ayah.id}
                        ref={(el) => {
                          ayahRefs.current[ayah.ayahNumber] = el;
                        }}
                        onClick={() => setSelectedAyah(ayah)}
                        className={`inline cursor-pointer rounded-lg px-1 transition-colors ${
                          isSyncedActive
                            ? 'bg-[#D3B477]/25'
                            : isSelected
                            ? 'bg-[#D3B477]/15'
                            : 'hover:bg-[#D3B477]/10'
                        }`}
                      >
                        {ayah.textArabic}
                        <span
                          className={`inline-block mx-2 font-sans text-sm sm:text-base font-semibold align-middle select-none tabular-nums ${mushafGoldColor}`}
                        >
                          ﴿{ayah.ayahNumber}﴾
                        </span>
                      </span>
                    );
                  })}
                </p>
              </div>

              {/* Clean Editorial Translation Footnotes below Mushaf flow */}
              {showTranslation && (
                <div className="pt-8 border-t border-current/12 dir-ltr text-left space-y-3.5 max-w-2xl mx-auto">
                  <h2 className={`text-xs font-bold tracking-wider ${mushafGoldColor}`}>
                    O'zbekcha ma'nolar tarjimasi
                  </h2>
                  {ayahs.map((a) => (
                    <p key={a.id} className={`text-sm leading-[1.8] ${mushafMutedColor}`}>
                      <span className={`font-bold tabular-nums mr-2 ${mushafGoldColor}`}>
                        {a.ayahNumber}.
                      </span>
                      {a.textUzbek}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Mode 2: Serene Verse-by-Verse Reading Column (No heavy nested cards, hairline dividers) */
            <div className="divide-y divide-current/10">
              {ayahs.map((ayah) => {
                const isSyncedActive =
                  playingSurah?.number === currentSurah.number &&
                  activeAyahNumber === ayah.ayahNumber;
                const bookmarked = isAyahBookmarked(currentSurah.number, ayah.ayahNumber);

                return (
                  <article
                    key={ayah.id}
                    ref={(el) => {
                      ayahRefs.current[ayah.ayahNumber] = el;
                    }}
                    className={`py-7 first:pt-2 last:pb-2 transition-colors rounded-2xl ${
                      isSyncedActive ? 'bg-[#D3B477]/12 px-4 -mx-4' : ''
                    }`}
                  >
                    {/* Quiet Ayah Utility Header */}
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className={`flex items-center gap-2 text-xs tabular-nums ${mushafMutedColor}`}>
                        <span className={`font-bold ${mushafGoldColor}`}>
                          {currentSurah.number}:{ayah.ayahNumber}
                        </span>
                        {isSyncedActive && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={mushafGoldColor}>Tilovat qilinmoqda</span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (playingSurah?.number !== currentSurah.number) {
                              playSurah(currentSurah, ayah.ayahNumber);
                            } else {
                              seekToAyah(ayah.ayahNumber);
                            }
                          }}
                          aria-label={`${ayah.ayahNumber}-oyatni tinglash`}
                          className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-current/10 transition-colors ${mushafMutedColor}`}
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleCopyAyah(ayah)}
                          aria-label="Oyatdan nusxa olish"
                          className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-current/10 transition-colors ${mushafMutedColor}`}
                        >
                          {copiedAyah === ayah.ayahNumber ? (
                            <Check className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            toggleBookmark({
                              surahNumber: currentSurah.number,
                              ayahNumber: ayah.ayahNumber,
                              surahName: currentSurah.nameUzbek,
                              textArabic: ayah.textArabic,
                              textUzbek: ayah.textUzbek,
                              timestampMs: ayah.startMs || 0,
                            });
                            setAyahs([...ayahs]);
                          }}
                          aria-label="Xatcho'pga saqlash"
                          className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-current/10 transition-colors ${mushafMutedColor}`}
                        >
                          <Bookmark
                            className={`w-4 h-4 ${bookmarked ? 'fill-[#D3B477] text-[#D3B477]' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* Sacred Arabic Text */}
                    <p className={`${fontClass} ${fontSizeStyle} text-right dir-rtl select-text mb-4`}>
                      {ayah.textArabic}
                      <span className={`inline-block mx-2 font-sans text-sm align-middle tabular-nums ${mushafGoldColor}`}>
                        ﴿{ayah.ayahNumber}﴾
                      </span>
                    </p>

                    {/* Transliteration */}
                    {showTransliteration && ayah.transliteration && (
                      <p className={`text-xs sm:text-sm italic mb-2 select-text ${mushafGoldColor}`}>
                        {ayah.transliteration}
                      </p>
                    )}

                    {/* Uzbek Translation */}
                    {showTranslation && ayah.textUzbek && (
                      <p className={`text-sm sm:text-[15px] leading-[1.75] max-w-2xl select-text ${mushafMutedColor}`}>
                        {ayah.textUzbek}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Prev / Next Surah Navigation */}
      <div className="flex items-center justify-between gap-4 pt-2">
        {selectedSurahNumber > 1 ? (
          <button
            type="button"
            onClick={() => handleSelectSurah(selectedSurahNumber - 1)}
            className="min-h-[44px] px-4 rounded-xl surface-card hover:border-[var(--border-strong)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 tactile-press"
          >
            <ChevronLeft className="w-4 h-4 text-[var(--text-accent)]" />
            <span>Oldingi sura</span>
          </button>
        ) : (
          <div />
        )}

        <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
          {selectedSurahNumber} / 114
        </span>

        {selectedSurahNumber < 114 ? (
          <button
            type="button"
            onClick={() => handleSelectSurah(selectedSurahNumber + 1)}
            className="min-h-[44px] px-4 rounded-xl surface-card hover:border-[var(--border-strong)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2 tactile-press"
          >
            <span>Keyingi sura</span>
            <ChevronRight className="w-4 h-4 text-[var(--text-accent)]" />
          </button>
        ) : (
          <div />
        )}
      </div>

      {/* Selected Ayah Inspection Sheet (Mushaf tap interaction: Translation, Tafsir & Audio Seek) */}
      <BottomSheet
        open={Boolean(selectedAyah && currentSurah)}
        onClose={() => setSelectedAyah(null)}
        title={
          selectedAyah && currentSurah
            ? `${currentSurah.nameUzbek} · ${currentSurah.number}:${selectedAyah.ayahNumber}`
            : ''
        }
        subtitle="Oyat tarjimasi, qiroat va xatcho'p amallari"
      >
        {selectedAyah && currentSurah && (
          <div className="space-y-5">
            <p className={`${fontClass} text-2xl sm:text-3xl leading-[2.2] text-right dir-rtl text-[var(--text-primary)]`}>
              {selectedAyah.textArabic}
            </p>

            {selectedAyah.transliteration && (
              <p className="text-xs italic text-[var(--text-accent)]">
                {selectedAyah.transliteration}
              </p>
            )}

            {selectedAyah.textUzbek && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-1">
                <p className="text-xs font-semibold text-[var(--text-accent)]">
                  O'zbekcha ma'no tarjimasi
                </p>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {selectedAyah.textUzbek}
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)] tabular-nums">
              {selectedAyah.juzNumber}-juz · {selectedAyah.pageNumber}-sahifa ·{' '}
              {selectedAyah.timestampStatus === 'verified'
                ? 'Audio vaqti sinxronlangan'
                : 'Audio vaqti kutilmoqda'}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (playingSurah?.number !== currentSurah.number) {
                    playSurah(currentSurah, selectedAyah.ayahNumber);
                  } else {
                    seekToAyah(selectedAyah.ayahNumber);
                  }
                  setSelectedAyah(null);
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-bold inline-flex items-center justify-center gap-2 tactile-press"
              >
                <Volume2 className="w-4 h-4" />
                <span>Shu oyatdan tinglash</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleBookmark({
                    surahNumber: currentSurah.number,
                    ayahNumber: selectedAyah.ayahNumber,
                    surahName: currentSurah.nameUzbek,
                    textArabic: selectedAyah.textArabic,
                    textUzbek: selectedAyah.textUzbek,
                    timestampMs: selectedAyah.startMs || 0,
                  });
                  setAyahs([...ayahs]);
                }}
                className="min-h-[44px] px-4 rounded-xl surface-card text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    isAyahBookmarked(currentSurah.number, selectedAyah.ayahNumber)
                      ? 'fill-[var(--accent-primary)] text-[var(--accent-primary)]'
                      : ''
                  }`}
                />
                <span>Xatcho'p</span>
              </button>

              <button
                type="button"
                onClick={() => handleCopyAyah(selectedAyah)}
                className="min-h-[44px] px-4 rounded-xl surface-card text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
              >
                {copiedAyah === selectedAyah.ayahNumber ? (
                  <Check className="w-4 h-4 text-[var(--state-success)]" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>Nusxa</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Typography & Mushaf Reading Comfort Sheet */}
      <BottomSheet
        open={typographySheetOpen}
        onClose={() => setTypographySheetOpen(false)}
        title="Mutolaa va shrift sozlamalari"
        subtitle="Mushaf matni, arabcha xat va sahifa fonini sozlang"
      >
        <div className="space-y-6">
          {/* Arabic Script Selection */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-accent)]">Arabcha xat uslubi</p>
            <div className="space-y-2">
              {ARABIC_FONT_OPTIONS.map((opt) => {
                const active = arabicFont === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setArabicFont(opt.id)}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--border-strong)]'
                        : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {opt.label}
                      </span>
                      <span className={`${opt.className} text-xl text-[var(--text-accent)]`}>
                        الْقُرْآنُ
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{opt.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Text Size */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-accent)]">Matn hajmi</p>
            <div className="grid grid-cols-3 gap-2">
              {(['normal', 'large', 'xlarge'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`min-h-[42px] rounded-xl text-xs font-bold border transition-colors ${
                    fontSize === sz
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {sz === 'normal' ? 'Kichik' : sz === 'large' ? "O'rta" : 'Katta'}
                </button>
              ))}
            </div>
          </div>

          {/* Mushaf Surface Comfort */}
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[var(--text-accent)]">Mushaf sahifa foni</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'theme', label: 'Tizim mavzusi' },
                  { id: 'warm-paper', label: 'Mushaf qog\'ozi' },
                  { id: 'emerald', label: 'Zumrad tun' },
                  { id: 'oled', label: 'OLED qora' },
                ] as Array<{ id: MushafSurfaceMode; label: string }>
              ).map((surf) => (
                <button
                  key={surf.id}
                  type="button"
                  onClick={() => setMushafSurface(surf.id)}
                  className={`min-h-[40px] px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                    mushafSurface === surf.id
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                  }`}
                >
                  {surf.label}
                </button>
              ))}
            </div>
          </div>

          {/* Reading Toggles */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            {[
              {
                label: "O'zbekcha ma'nolar tarjimasi",
                checked: showTranslation,
                onChange: setShowTranslation,
              },
              {
                label: 'Lotincha transkripsiya',
                checked: showTransliteration,
                onChange: setShowTransliteration,
              },
              {
                label: 'Audio bilan avto-siljish',
                checked: autoScroll,
                onChange: setAutoScroll,
              },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center justify-between min-h-[44px] py-1 cursor-pointer"
              >
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.onChange(e.target.checked)}
                  className="w-5 h-5 rounded accent-[var(--accent-primary)]"
                />
              </label>
            ))}
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
