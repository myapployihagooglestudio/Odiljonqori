/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Unified Quran Directory (114 Surahs · 30 Juz · Live Search)
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  ArrowUpDown,
  LayoutGrid,
  List,
  Volume2,
  BookOpen,
  X,
} from 'lucide-react';
import { Surah } from '../types/quran';
import { getAllSurahs } from '../services/storageService';
import { SurahCard } from '../components/surah/SurahCard';
import { useAudio } from '../context/AudioContext';
import {
  SurfaceCard,
  SegmentedControl,
  EmptyState,
  LoadingSkeleton,
} from '../components/ui/DesignPrimitives';

interface QuranListViewProps {
  onOpenSurah: (surahNumber: number) => void;
  onOpenReader?: (surahNumber: number) => void;
  searchQuery?: string;
  setSearchQuery?: (q: string) => void;
}

export const QuranListView: React.FC<QuranListViewProps> = ({
  onOpenSurah,
  onOpenReader,
  searchQuery = '',
  setSearchQuery,
}) => {
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [loading, setLoading] = useState(true);
  const [directoryTab, setDirectoryTab] = useState<'surahs' | 'juz'>('surahs');
  const [activeFilter, setActiveFilter] = useState<'all' | 'makkah' | 'madinah' | 'has_audio' | 'juz_30'>('all');
  const [selectedJuz, setSelectedJuz] = useState<number | 'all'>('all');
  const [sortBy, setSortBy] = useState<'mushaf' | 'revelation' | 'ayah_count'>('mushaf');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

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
    return () => {
      active = false;
    };
  }, []);

  const filteredSurahs = useMemo(() => {
    return surahs
      .filter((s) => {
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchNum = s.number.toString() === q;
          const matchUz = s.nameUzbek.toLowerCase().includes(q);
          const matchAr = s.nameArabic.includes(q);
          const matchTr = s.nameTransliteration.toLowerCase().includes(q);
          const matchMeaning = s.nameMeaning.toLowerCase().includes(q);
          if (!matchNum && !matchUz && !matchAr && !matchTr && !matchMeaning) {
            return false;
          }
        }

        if (activeFilter === 'makkah' && s.revelationType !== 'Makkah') return false;
        if (activeFilter === 'madinah' && s.revelationType !== 'Madinah') return false;
        if (activeFilter === 'has_audio' && !s.audioUrl) return false;
        if (activeFilter === 'juz_30' && s.number < 78) return false;

        if (selectedJuz !== 'all' && !s.juzNumbers.includes(selectedJuz)) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'mushaf') return a.number - b.number;
        if (sortBy === 'revelation') return a.revelationOrder - b.revelationOrder;
        if (sortBy === 'ayah_count') return b.ayahCount - a.ayahCount;
        return 0;
      });
  }, [surahs, searchQuery, activeFilter, selectedJuz, sortBy]);

  // Group surahs by 30 Juz
  const juzDirectory = useMemo(() => {
    return Array.from({ length: 30 }, (_, idx) => {
      const juzNum = idx + 1;
      const memberSurahs = surahs.filter((s) => s.juzNumbers.includes(juzNum));
      return {
        juzNumber: juzNum,
        surahs: memberSurahs,
        firstSurah: memberSurahs[0],
        lastSurah: memberSurahs[memberSurahs.length - 1],
      };
    });
  }, [surahs]);

  const audioCount = useMemo(() => surahs.filter((s) => Boolean(s.audioUrl)).length, [surahs]);

  return (
    <div className="space-y-6 pb-28">
      {/* Header & Directory Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text-accent)] tabular-nums">
            114 sura · 30 juz · {audioCount} ta audio yuklangan
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Qur'oni Karim katalogi
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Sura nomi, tartib raqami, arabcha nomi yoki juz bo'yicha tezkor qidiruv
          </p>
        </div>

        <SegmentedControl
          layoutId="quran-directory-tab"
          value={directoryTab}
          onChange={setDirectoryTab}
          options={[
            { id: 'surahs', label: '114 ta Sura', count: surahs.length || 114 },
            { id: 'juz', label: '30 ta Juz' },
          ]}
        />
      </div>

      {/* Unified Search & Toolbar */}
      <SurfaceCard padding="sm" className="space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery?.(e.target.value)}
              placeholder="Sura nomi, ma'nosi, arabcha nomi yoki raqamini kiriting (masalan: Yosin, 36)..."
              className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] focus:border-[var(--border-strong)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery?.('')}
                aria-label="Qidiruvni tozalash"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {directoryTab === 'surahs' && (
            <div className="flex items-center gap-2 shrink-0">
              {/* Sort */}
              <div className="flex items-center gap-2 min-h-[44px] px-3 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                <ArrowUpDown className="w-3.5 h-3.5 text-[var(--text-accent)] shrink-0" />
                <select
                  aria-label="Saralash tartibi"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'mushaf' | 'revelation' | 'ayah_count')}
                  className="bg-transparent text-[var(--text-primary)] font-medium cursor-pointer"
                >
                  <option value="mushaf" className="bg-[var(--bg-surface-elevated)]">
                    Mushaf tartibi (1–114)
                  </option>
                  <option value="revelation" className="bg-[var(--bg-surface-elevated)]">
                    Nozil bo'lish tartibi
                  </option>
                  <option value="ayah_count" className="bg-[var(--bg-surface-elevated)]">
                    Oyatlar soni bo'yicha
                  </option>
                </select>
              </div>

              {/* Grid / List Toggle */}
              <div className="flex items-center p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Katak ko'rinishi"
                  className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="Ro'yxat ko'rinishi"
                  className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors ${
                    viewMode === 'list'
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Interactive Filter Row (Surahs tab) */}
        {directoryTab === 'surahs' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-none pt-1">
            {[
              { id: 'all', label: `Barchasi (${surahs.length || 114})` },
              { id: 'makkah', label: 'Makkiy (86)' },
              { id: 'madinah', label: 'Madaniy (28)' },
              { id: 'has_audio', label: `Audio tayyor (${audioCount})` },
              { id: 'juz_30', label: '30-juz (Amma)' },
            ].map((tab) => {
              const active = activeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveFilter(tab.id as typeof activeFilter)}
                  className={`px-3.5 py-2 min-h-[38px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            <select
              aria-label="Juz bo'yicha saralash"
              value={selectedJuz}
              onChange={(e) =>
                setSelectedJuz(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border border-[var(--border-subtle)] cursor-pointer shrink-0"
            >
              <option value="all" className="bg-[var(--bg-surface-elevated)]">
                Barcha juzlar (1–30)
              </option>
              {Array.from({ length: 30 }, (_, i) => i + 1).map((juz) => (
                <option key={juz} value={juz} className="bg-[var(--bg-surface-elevated)]">
                  {juz}-juz
                </option>
              ))}
            </select>
          </div>
        )}
      </SurfaceCard>

      {/* Main Content Area */}
      {loading ? (
        <LoadingSkeleton rows={9} grid />
      ) : directoryTab === 'surahs' ? (
        filteredSurahs.length > 0 ? (
          viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSurahs.map((surah) => (
                <SurahCard
                  key={surah.id}
                  surah={surah}
                  onRead={(num) => onOpenSurah(num)}
                  onListen={(s) => playSurah(s)}
                />
              ))}
            </div>
          ) : (
            <SurfaceCard padding="none" className="overflow-hidden divide-y divide-[var(--border-subtle)]">
              {filteredSurahs.map((surah) => (
                <div
                  key={surah.id}
                  onClick={() => onOpenSurah(surah.number)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenSurah(surah.number);
                    }
                  }}
                  className="px-4 sm:px-5 py-3.5 hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-xs font-bold tabular-nums text-[var(--text-accent)] flex items-center justify-center shrink-0">
                      {surah.number}
                    </span>
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {surah.nameUzbek}
                      </h4>
                      <p className="text-xs text-[var(--text-muted)] tabular-nums truncate">
                        {surah.revelationType === 'Makkah' ? 'Makkiy' : 'Madaniy'} ·{' '}
                        {surah.ayahCount} oyat · {surah.nameMeaning}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-arabic-uthmani text-xl text-[var(--text-accent)]">
                      {surah.nameArabic}
                    </span>
                    <button
                      type="button"
                      aria-label={`${surah.nameUzbek} surasini tinglash`}
                      onClick={(e) => {
                        e.stopPropagation();
                        playSurah(surah);
                      }}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-primary)] text-[var(--text-secondary)] hover:text-[var(--text-on-accent)] border border-[var(--border-subtle)] transition-colors"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </SurfaceCard>
          )
        ) : (
          <EmptyState
            icon={BookOpen}
            title="Mos sura topilmadi"
            description="Qidiruv so'zini tekshirib ko'ring yoki tanlangan filtrlarni tozalang."
            actionLabel="Filtrlarni tozalash"
            onAction={() => {
              setSearchQuery?.('');
              setActiveFilter('all');
              setSelectedJuz('all');
            }}
          />
        )
      ) : (
        /* 30 Juz Directory View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {juzDirectory.map((juz) => (
            <SurfaceCard key={juz.juzNumber} padding="md" className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-accent)] tabular-nums">
                    {juz.juzNumber}-JUZ
                  </p>
                  <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                    {juz.firstSurah ? `${juz.firstSurah.nameUzbek}` : `${juz.juzNumber}-pora`}
                    {juz.lastSurah && juz.lastSurah.number !== juz.firstSurah?.number
                      ? ` — ${juz.lastSurah.nameUzbek}`
                      : ''}
                  </h3>
                </div>
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {juz.surahs.length} sura
                </span>
              </div>

              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {juz.surahs.map((s) => (
                  <button
                    key={s.number}
                    type="button"
                    onClick={() => (onOpenReader ? onOpenReader(s.number) : onOpenSurah(s.number))}
                    className="w-full px-3 py-2 rounded-xl hover:bg-[var(--bg-surface-hover)] flex items-center justify-between text-left transition-colors"
                  >
                    <span className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                      {s.number}. {s.nameUzbek}
                    </span>
                    <span className="font-arabic-uthmani text-base text-[var(--text-accent)]">
                      {s.nameArabic}
                    </span>
                  </button>
                ))}
              </div>
            </SurfaceCard>
          ))}
        </div>
      )}
    </div>
  );
};
