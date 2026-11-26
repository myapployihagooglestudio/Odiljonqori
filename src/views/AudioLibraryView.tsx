/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Qari Profile & Authentic Audio Library View
 * Displays only genuine uploaded audio status (never fabricates or substitutes reciters).
 */

import React, { useEffect, useState, useMemo } from 'react';
import {
  Play,
  Pause,
  Headphones,
  Search,
  Maximize2,
  BookOpen,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { Surah } from '../types/quran';
import { getAllSurahs } from '../services/storageService';
import { useAudio } from '../context/AudioContext';
import {
  SurfaceCard,
  SegmentedControl,
  EmptyState,
  LoadingSkeleton,
} from '../components/ui/DesignPrimitives';
import { BRAND_ASSETS } from '../design-system/tokens';
import { triggerHaptic } from '../design-system/motion';

interface AudioLibraryViewProps {
  onOpenSurah: (surahNumber: number) => void;
}

export const AudioLibraryView: React.FC<AudioLibraryViewProps> = ({ onOpenSurah }) => {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'available' | 'pending'>('all');
  const [query, setQuery] = useState('');

  const {
    currentSurah,
    isPlaying,
    playSurah,
    togglePlay,
    setPlayerModalOpen,
  } = useAudio();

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
    return () => {
      active = false;
    };
  }, []);

  const availableSurahs = useMemo(() => surahs.filter((s) => Boolean(s.audioUrl)), [surahs]);

  const filtered = useMemo(() => {
    return surahs.filter((s) => {
      if (filter === 'available' && !s.audioUrl) return false;
      if (filter === 'pending' && s.audioUrl) return false;
      if (query.trim()) {
        const q = query.toLowerCase().trim();
        return (
          s.number.toString() === q ||
          s.nameUzbek.toLowerCase().includes(q) ||
          s.nameArabic.includes(q)
        );
      }
      return true;
    });
  }, [surahs, filter, query]);

  const formatDuration = (secs?: number | null) => {
    if (!secs || isNaN(secs)) return '—';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="space-y-8 pb-28">
      {/* Qari Profile Showcase */}
      <SurfaceCard elevated padding="lg" className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-4 lg:col-span-3 flex justify-center md:justify-start">
          <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-3xl overflow-hidden border border-[var(--border-default)] shadow-xl">
            <img
              src={BRAND_ASSETS.qariEmblem}
              alt="Odiljon Qori rasmiy tilovat kutubxonasi"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <div className="md:col-span-8 lg:col-span-9 space-y-4 text-center md:text-left">
          <p className="text-xs font-semibold text-[var(--text-accent)]">
            Rasmiy qori profili · 114 sura audio katalogi
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
            Odiljon Qori Tilovatlari
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
            Ushbu bo'limda faqat Odiljon Qori tomonidan ijro etilgan va boshqaruv markazida tekshirilib yuklangan haqiqiy audio tilovatlar joylashtiriladi. Hali yuklanmagan suralar ochiqcha «Kutilmoqda» holatida ko'rsatiladi.
          </p>

          <div className="flex flex-wrap items-center justify-center md:justify-start gap-6 pt-1 text-xs text-[var(--text-muted)] tabular-nums">
            <div>
              <span className="text-lg font-extrabold text-[var(--text-primary)] block">
                {availableSurahs.length} / 114
              </span>
              <span>Yuklangan audio</span>
            </div>
            <div>
              <span className="text-lg font-extrabold text-[var(--text-primary)] block">
                {surahs.filter((s) => s.timestampsVerified).length} ta
              </span>
              <span>Sinxronlashtirilgan</span>
            </div>
            <div>
              <span className="text-lg font-extrabold text-[var(--text-primary)] block">
                Hafs an Osim
              </span>
              <span>Qiroat rivoyati</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                const firstPlayable = availableSurahs[0] || surahs[0];
                if (firstPlayable) playSurah(firstPlayable);
              }}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-bold inline-flex items-center gap-2 tactile-press"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {availableSurahs.length > 0
                  ? `${availableSurahs[0].nameUzbek} tilovatini boshlash`
                  : '1-suradan tekshirish'}
              </span>
            </button>

            {currentSurah && (
              <button
                type="button"
                onClick={() => setPlayerModalOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2"
              >
                <Maximize2 className="w-4 h-4 text-[var(--text-accent)]" />
                <span>To'liq pleyer</span>
              </button>
            )}
          </div>
        </div>
      </SurfaceCard>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <SegmentedControl
          layoutId="audio-lib-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'all', label: 'Barchasi', count: surahs.length || 114 },
            { id: 'available', label: 'Audio tayyor', count: availableSurahs.length },
            { id: 'pending', label: 'Kutilmoqda', count: Math.max(0, (surahs.length || 114) - availableSurahs.length) },
          ]}
        />

        <div className="relative md:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sura qidirish..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      </div>

      {/* Audio Tracklist Table */}
      {loading ? (
        <LoadingSkeleton rows={8} />
      ) : filtered.length > 0 ? (
        <SurfaceCard padding="none" className="divide-y divide-[var(--border-subtle)] overflow-hidden">
          {filtered.map((surah) => {
            const isCurrent = currentSurah?.number === surah.number;
            const isThisPlaying = isCurrent && isPlaying;
            const hasAudio = Boolean(surah.audioUrl);

            return (
              <div
                key={surah.id}
                className={`px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                  isCurrent ? 'bg-[var(--accent-primary-soft)]' : 'hover:bg-[var(--bg-surface-hover)]/60'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      if (isCurrent) togglePlay();
                      else playSurah(surah);
                    }}
                    aria-label={`${surah.nameUzbek} tilovatini ijro etish`}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors tactile-press ${
                      isThisPlaying
                        ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : hasAudio
                        ? 'bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-primary)] text-[var(--text-accent)] hover:text-[var(--text-on-accent)] border border-[var(--border-default)]'
                        : 'bg-[var(--bg-surface-muted)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {isThisPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                        {String(surah.number).padStart(3, '0')}
                      </span>
                      <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {surah.nameUzbek}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                      <span>{surah.ayahCount} oyat</span>
                      <span aria-hidden="true">·</span>
                      {hasAudio ? (
                        <span className="inline-flex items-center gap-1 text-[var(--state-success)] font-medium">
                          <CheckCircle2 className="w-3 h-3" />
                          Oqimli ijro tayyor
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Admin yuklashi kutilmoqda
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className="hidden sm:inline font-arabic-uthmani text-xl text-[var(--text-accent)]">
                    {surah.nameArabic}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] w-12 text-right">
                    {formatDuration(surah.audioDurationSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenSurah(surah.number)}
                    aria-label={`${surah.nameUzbek} matnini ochish`}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
                  >
                    <BookOpen className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </SurfaceCard>
      ) : (
        <EmptyState
          icon={Headphones}
          title="Audio yozuv topilmadi"
          description={
            filter === 'available'
              ? "Hozircha yuklangan sura audiosi topilmadi. Administrator Boshqaruv Markazi orqali Odiljon Qori MP3 fayllarini yuklashi mumkin."
              : "Qidiruv mezoniga mos sura topilmadi."
          }
          actionLabel="Barcha 114 surani ko'rish"
          onAction={() => {
            setFilter('all');
            setQuery('');
          }}
        />
      )}
    </div>
  );
};
