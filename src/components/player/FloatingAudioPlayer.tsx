/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Persistent Liquid Glass Mini Audio Player
 */

import React from 'react';
import { Play, Pause, SkipBack, SkipForward, RotateCcw, RotateCw, Maximize2, X, AlertCircle } from 'lucide-react';
import { useAudio } from '../../context/AudioContext';
import { BRAND_ASSETS } from '../../design-system/tokens';
import { triggerHaptic } from '../../design-system/motion';

export const FloatingAudioPlayer: React.FC = () => {
  const {
    currentSurah,
    isPlaying,
    currentTime,
    duration,
    activeAyahNumber,
    togglePlay,
    playNext,
    playPrevious,
    skipTime,
    seekTo,
    setPlayerModalOpen,
    audioNotice,
    clearAudioNotice,
  } = useAudio();

  if (!currentSurah && !audioNotice) {
    return null;
  }

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <>
      {/* Notice Banner (missing audio or timestamp info) */}
      {audioNotice && (
        <div className="fixed bottom-[152px] md:bottom-24 left-3 right-3 max-w-xl mx-auto z-40">
          <div className="liquid-glass rounded-2xl px-4 py-3.5 flex items-start gap-3 text-[var(--text-primary)]">
            <AlertCircle className="w-5 h-5 text-[var(--text-accent)] shrink-0 mt-0.5" />
            <div className="flex-1 text-xs sm:text-sm leading-relaxed">
              <span className="font-semibold text-[var(--text-accent)] block mb-0.5">
                Audio xabarnomasi
              </span>
              <span className="text-[var(--text-secondary)]">{audioNotice}</span>
            </div>
            <button
              type="button"
              onClick={clearAudioNotice}
              aria-label="Xabarni yopish"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Persistent Floating Mini-Player */}
      {currentSurah && (
        <div className="fixed bottom-[76px] md:bottom-4 left-3 right-3 max-w-4xl mx-auto z-30">
          <div className="liquid-glass rounded-2xl overflow-hidden text-[var(--text-primary)]">
            {/* Interactive Progress Scrubber */}
            <div
              role="slider"
              aria-label="Audio vaqt chizig'i"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration || 0)}
              aria-valuenow={Math.round(currentTime)}
              tabIndex={0}
              className="w-full bg-[var(--border-subtle)] h-1.5 cursor-pointer relative group"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                seekTo(pos * duration);
              }}
            >
              <div
                className="h-full bg-[var(--accent-primary)] transition-[width] duration-150"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3">
              {/* Track Identity */}
              <button
                type="button"
                onClick={() => setPlayerModalOpen(true)}
                className="flex items-center gap-3 flex-1 min-w-0 text-left group"
              >
                <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 border border-[var(--border-default)] bg-[var(--bg-surface-muted)]">
                  <img
                    src={BRAND_ASSETS.qariEmblem}
                    alt="Odiljon Qori tilovati"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-[var(--text-primary)] truncate group-hover:text-[var(--text-accent)] transition-colors">
                      {currentSurah.number}. {currentSurah.nameUzbek}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] truncate">
                    <span>Odiljon Qori</span>
                    {activeAyahNumber && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums text-[var(--text-accent)] font-medium">
                          {activeAyahNumber}-oyat
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </button>

              {/* Time Indicator (Desktop) */}
              <div className="hidden md:flex items-center gap-1.5 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                <span>{formatTime(currentTime)}</span>
                <span aria-hidden="true">/</span>
                <span>{formatTime(duration)}</span>
              </div>

              {/* Transport Controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => skipTime(-10)}
                  aria-label="10 soniya orqaga"
                  className="hidden sm:flex min-w-[38px] min-h-[38px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={playPrevious}
                  aria-label="Oldingi sura"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <SkipBack className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    togglePlay();
                  }}
                  aria-label={isPlaying ? "To'xtatish" : 'Tinglash'}
                  className="w-10 h-10 rounded-full bg-[var(--accent-primary)] text-[var(--text-on-accent)] flex items-center justify-center hover:opacity-92 tactile-press shrink-0"
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={playNext}
                  aria-label="Keyingi sura"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <SkipForward className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => skipTime(10)}
                  aria-label="10 soniya oldinga"
                  className="hidden sm:flex min-w-[38px] min-h-[38px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setPlayerModalOpen(true)}
                  aria-label="To'liq pleyerni ochish"
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:text-[var(--text-accent)] hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
