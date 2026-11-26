/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Editorial Surah Card Component
 * Zero-pill unboxed metadata, tabular numerals, all 4 theme modes supported.
 */

import React from 'react';
import { Play, Pause, BookOpen } from 'lucide-react';
import { Surah } from '../../types/quran';
import { useAudio } from '../../context/AudioContext';
import { triggerHaptic } from '../../design-system/motion';

interface SurahCardProps {
  surah: Surah;
  onRead: (surahNumber: number) => void;
  onListen?: (surah: Surah) => void;
}

export const SurahCard: React.FC<SurahCardProps> = ({ surah, onRead, onListen }) => {
  const { playSurah, togglePlay, currentSurah, isPlaying } = useAudio();

  const isCurrentSurah = currentSurah?.number === surah.number;
  const isCurrentPlaying = isCurrentSurah && isPlaying;
  const hasAudio = Boolean(surah.audioUrl);

  const handlePlayClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic('light');
    if (isCurrentSurah) {
      togglePlay();
    } else if (onListen) {
      onListen(surah);
    } else {
      playSurah(surah);
    }
  };

  return (
    <article
      onClick={() => onRead(surah.number)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onRead(surah.number);
        }
      }}
      className={`group rounded-2xl p-5 transition-all duration-200 cursor-pointer flex flex-col justify-between gap-4 tactile-press ${
        isCurrentPlaying
          ? 'bg-[var(--bg-surface-elevated)] border border-[var(--border-strong)] shadow-[var(--shadow-ambient-gold)]'
          : 'surface-card hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
      }`}
    >
      {/* Top Row: Number, Names & Authentic Arabic Calligraphy */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 tabular-nums text-sm font-bold border transition-colors ${
              isCurrentPlaying
                ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                : 'bg-[var(--bg-surface-muted)] text-[var(--text-accent)] border-[var(--border-subtle)] group-hover:border-[var(--border-strong)]'
            }`}
          >
            {surah.number}
          </div>

          <div className="min-w-0">
            <h3 className="text-base font-bold text-[var(--text-primary)] group-hover:text-[var(--text-accent)] transition-colors truncate">
              {surah.nameUzbek}
            </h3>
            <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
              {surah.nameMeaning}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="font-arabic-uthmani text-2xl text-[var(--text-accent)] leading-tight block">
            {surah.nameArabic}
          </span>
        </div>
      </div>

      {/* Unboxed Clean Metadata Row (Zero-Pill Discipline) */}
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] pt-3 border-t border-[var(--border-subtle)]">
        <div className="flex items-center gap-1.5 truncate tabular-nums">
          <span>{surah.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'}</span>
          <span aria-hidden="true">·</span>
          <span>{surah.ayahCount} oyat</span>
          <span aria-hidden="true">·</span>
          <span>{surah.juzNumbers[0]}-juz</span>
        </div>

        <span
          className={`font-medium shrink-0 ${
            hasAudio ? 'text-[var(--state-success)]' : 'text-[var(--text-muted)]'
          }`}
        >
          {hasAudio ? 'Audio tayyor' : 'Audio kutilmoqda'}
        </span>
      </div>

      {/* Action Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handlePlayClick}
          className={`flex-1 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            isCurrentPlaying
              ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
              : 'bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-primary)] text-[var(--text-primary)] hover:text-[var(--text-on-accent)] border border-[var(--border-subtle)]'
          }`}
        >
          {isCurrentPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>To'xtatish</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Tinglash</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRead(surah.number);
          }}
          className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-transparent hover:bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors flex items-center gap-1.5 whitespace-nowrap"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>O'qish</span>
        </button>
      </div>
    </article>
  );
};
