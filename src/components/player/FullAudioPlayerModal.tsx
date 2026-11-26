/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Expanded Fullscreen Audio Player & Ayah Sync Deck
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Repeat,
  Repeat1,
  ListMusic,
  Bookmark,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useAudio } from '../../context/AudioContext';
import { toggleBookmark, isAyahBookmarked } from '../../services/storageService';
import { BRAND_ASSETS } from '../../design-system/tokens';
import { MOTION_EASE, triggerHaptic } from '../../design-system/motion';

export const FullAudioPlayerModal: React.FC = () => {
  const {
    currentSurah,
    currentAyahs,
    isPlaying,
    currentTime,
    duration,
    activeAyahNumber,
    playbackSpeed,
    repeatMode,
    isPlayerModalOpen,
    hasAudio,
    togglePlay,
    seekTo,
    seekToAyah,
    skipTime,
    setPlaybackSpeed,
    setRepeatMode,
    playNext,
    playPrevious,
    setPlayerModalOpen,
  } = useAudio();

  const [showAyahList, setShowAyahList] = useState(false);
  const [speedDropdownOpen, setSpeedDropdownOpen] = useState(false);
  const [, forceUpdate] = useState(0);

  useEffect(() => {
    if (!isPlayerModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlayerModalOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isPlayerModalOpen, setPlayerModalOpen]);

  const formatTime = (secs: number) => {
    if (isNaN(secs) || secs < 0) return '0:00';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const speeds = [0.75, 1, 1.25, 1.5, 2];

  const cycleRepeat = () => {
    triggerHaptic('light');
    if (repeatMode === 'off') setRepeatMode('ayah');
    else if (repeatMode === 'ayah') setRepeatMode('surah');
    else if (repeatMode === 'surah') setRepeatMode('playlist');
    else setRepeatMode('off');
  };

  const activeAyah =
    currentAyahs.find((a) => a.ayahNumber === activeAyahNumber) || currentAyahs[0];

  return (
    <AnimatePresence>
      {isPlayerModalOpen && currentSurah && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="To'liq audio pleyer"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.24, ease: MOTION_EASE.expoOut }}
          className="fixed inset-0 z-50 bg-[var(--bg-canvas)]/96 backdrop-blur-2xl text-[var(--text-primary)] flex flex-col justify-between overflow-y-auto p-4 sm:p-6 lg:p-8"
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between max-w-3xl mx-auto w-full gap-4">
            <button
              type="button"
              onClick={() => setPlayerModalOpen(false)}
              aria-label="Pleyerni yopish"
              className="min-w-[44px] min-h-[44px] rounded-xl surface-card flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] tactile-press"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center min-w-0">
              <p className="text-xs text-[var(--text-accent)] font-medium">
                Odiljon Qori · {hasAudio ? 'Oqimli ijro (Streaming)' : 'Audio fayl kutilmoqda'}
              </p>
              <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
                {currentSurah.number}. {currentSurah.nameUzbek}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setShowAyahList((prev) => !prev)}
              aria-label="Oyatlar navbati"
              aria-pressed={showAyahList}
              className={`min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-colors tactile-press ${
                showAyahList
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] border-transparent'
                  : 'surface-card text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListMusic className="w-5 h-5" />
            </button>
          </div>

          {/* Center Presentation or Interactive Ayah Queue */}
          <div className="max-w-3xl mx-auto w-full py-6 flex-1 flex flex-col justify-center items-center">
            {!showAyahList ? (
              <div className="w-full flex flex-col items-center gap-6">
                {/* Album-style Qari Presentation */}
                <div className="relative w-52 h-52 sm:w-64 sm:h-64 rounded-3xl overflow-hidden border border-[var(--border-default)] shadow-2xl">
                  <img
                    src={BRAND_ASSETS.qariEmblem}
                    alt="Odiljon Qori Qur'on tilovati"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex flex-col items-center justify-end p-5 text-center">
                    <span className="font-arabic-uthmani text-3xl sm:text-4xl text-[#F3EFE4] leading-snug">
                      {currentSurah.nameArabic}
                    </span>
                    <span className="text-xs text-[#D3B477] mt-1">
                      {currentSurah.nameMeaning}
                    </span>
                  </div>
                </div>

                {/* Live Synchronized Active Ayah Display */}
                {activeAyah && (
                  <div className="w-full surface-card rounded-2xl p-5 sm:p-6 text-center space-y-3">
                    <div className="flex items-center justify-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                      <span className="font-semibold text-[var(--text-accent)]">
                        {currentSurah.number}:{activeAyah.ayahNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      {activeAyah.timestampStatus === 'verified' ? (
                        <span className="inline-flex items-center gap-1 text-[var(--state-success)]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sinxronlashtirilgan
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          Vaqt belgisi kutilmoqda
                        </span>
                      )}
                    </div>

                    <p className="font-arabic-uthmani text-2xl sm:text-3xl text-[var(--text-primary)] leading-[2.2]">
                      {activeAyah.textArabic}
                    </p>

                    {activeAyah.textUzbek && (
                      <p className="text-sm text-[var(--text-secondary)] max-w-2xl mx-auto leading-relaxed">
                        {activeAyah.textUzbek}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full h-[360px] sm:h-[420px] surface-card rounded-2xl overflow-hidden flex flex-col">
                <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--text-primary)] tabular-nums">
                    Oyatlar ro'yxati ({currentAyahs.length})
                  </span>
                  <span className="text-[var(--text-muted)]">
                    O'tish uchun oyat ustiga bosing
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                  {currentAyahs.map((ayah) => {
                    const isActive = activeAyahNumber === ayah.ayahNumber;
                    const bookmarked = isAyahBookmarked(currentSurah.number, ayah.ayahNumber);
                    return (
                      <div
                        key={ayah.id}
                        onClick={() => seekToAyah(ayah.ayahNumber)}
                        className={`px-5 py-3.5 cursor-pointer transition-colors flex items-center justify-between gap-4 ${
                          isActive
                            ? 'bg-[var(--accent-primary-soft)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span className="w-7 h-7 rounded-lg bg-[var(--bg-surface-muted)] text-[var(--text-accent)] text-xs font-bold tabular-nums flex items-center justify-center shrink-0">
                            {ayah.ayahNumber}
                          </span>
                          <p className="font-arabic-uthmani text-lg text-[var(--text-primary)] truncate">
                            {ayah.textArabic}
                          </p>
                        </div>

                        <button
                          type="button"
                          aria-label="Xatcho'pga saqlash"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleBookmark({
                              surahNumber: currentSurah.number,
                              ayahNumber: ayah.ayahNumber,
                              surahName: currentSurah.nameUzbek,
                              textArabic: ayah.textArabic,
                              textUzbek: ayah.textUzbek,
                              timestampMs: ayah.startMs || 0,
                            });
                            forceUpdate((n) => n + 1);
                          }}
                          className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-accent)]"
                        >
                          <Bookmark
                            className={`w-4 h-4 ${
                              bookmarked ? 'fill-[var(--accent-primary)] text-[var(--accent-primary)]' : ''
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Transport Controls Deck */}
          <div className="max-w-3xl mx-auto w-full pt-5 border-t border-[var(--border-subtle)] space-y-5">
            <div className="space-y-1.5">
              <input
                type="range"
                aria-label="Audio ijro vaqti"
                min="0"
                max={duration || 100}
                step="0.1"
                value={currentTime}
                onChange={(e) => seekTo(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-[var(--border-subtle)] rounded-lg appearance-none cursor-pointer gold-slider"
              />
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[var(--text-muted)]">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              {/* Speed Selector */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSpeedDropdownOpen((prev) => !prev)}
                  className="min-w-[52px] min-h-[42px] px-3 rounded-xl surface-card text-xs font-bold tabular-nums text-[var(--text-accent)] hover:border-[var(--border-strong)] transition-colors"
                >
                  {playbackSpeed}x
                </button>
                {speedDropdownOpen && (
                  <div className="absolute bottom-full mb-2 left-0 surface-elevated rounded-xl p-1.5 flex flex-col gap-1 z-20 min-w-[72px]">
                    {speeds.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setPlaybackSpeed(s);
                          setSpeedDropdownOpen(false);
                        }}
                        className={`px-3 py-1.5 text-xs font-semibold tabular-nums rounded-lg transition-colors ${
                          playbackSpeed === s
                            ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Core Transport Controls */}
              <div className="flex items-center gap-2 sm:gap-4">
                <button
                  type="button"
                  onClick={() => skipTime(-10)}
                  aria-label="10 soniya orqaga"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={playPrevious}
                  aria-label="Oldingi sura"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
                >
                  <SkipBack className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    togglePlay();
                  }}
                  aria-label={isPlaying ? "To'xtatish" : 'Tinglash'}
                  className="w-14 h-14 rounded-full bg-[var(--accent-primary)] text-[var(--text-on-accent)] flex items-center justify-center hover:opacity-92 tactile-press shadow-[var(--shadow-ambient-gold)]"
                >
                  {isPlaying ? (
                    <Pause className="w-6 h-6 fill-current" />
                  ) : (
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={playNext}
                  aria-label="Keyingi sura"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
                >
                  <SkipForward className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => skipTime(10)}
                  aria-label="10 soniya oldinga"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors"
                >
                  <RotateCw className="w-5 h-5" />
                </button>
              </div>

              {/* Repeat Mode (Off -> Ayah -> Surah -> Playlist) */}
              <button
                type="button"
                onClick={cycleRepeat}
                aria-label="Takrorlash rejimi"
                title={
                  repeatMode === 'off'
                    ? "Takrorlash: O'chirilgan"
                    : repeatMode === 'ayah'
                    ? 'Takrorlash: Joriy oyatni takrorlash (Hifz)'
                    : repeatMode === 'surah'
                    ? 'Takrorlash: Surani takrorlash'
                    : 'Takrorlash: Ketma-ket tinglash'
                }
                className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center gap-1 transition-colors ${
                  repeatMode !== 'off'
                    ? 'bg-[var(--accent-primary-soft)] border-[var(--border-strong)] text-[var(--text-accent)]'
                    : 'surface-card text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {repeatMode === 'surah' || repeatMode === 'ayah' ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
                {repeatMode === 'ayah' && (
                  <span className="text-[10px] font-bold">Oyat</span>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
