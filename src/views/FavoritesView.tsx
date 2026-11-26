/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Favorites & Bookmarks View (Personal Cabinet)
 */

import React, { useState, useEffect } from 'react';
import { Bookmark, Play, Trash2, BookOpen } from 'lucide-react';
import { Bookmark as BookmarkType, Surah } from '../types/quran';
import {
  getBookmarks,
  toggleBookmark,
  getAllSurahs,
  fetchCloudUserBookmarks,
} from '../services/storageService';
import { auth } from '../services/firebase';
import { useAudio } from '../context/AudioContext';
import { SurfaceCard, EmptyState, LoadingSkeleton } from '../components/ui/DesignPrimitives';
import { PrimaryRoute } from '../components/common/Header';

interface FavoritesViewProps {
  onOpenSurah: (num: number) => void;
  onNavigateCabinet?: (tab: PrimaryRoute) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  onOpenSurah,
  onNavigateCabinet,
}) => {
  const [bookmarks, setBookmarks] = useState<BookmarkType[]>([]);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [loading, setLoading] = useState(true);
  const { playSurah } = useAudio();

  useEffect(() => {
    let active = true;
    const loadBookmarks = auth?.currentUser
      ? fetchCloudUserBookmarks(auth.currentUser.uid)
      : Promise.resolve(getBookmarks());

    Promise.all([loadBookmarks, getAllSurahs()]).then(([bm, sList]) => {
      if (active) {
        setBookmarks(bm);
        setSurahs(sList);
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleRemove = (b: BookmarkType) => {
    toggleBookmark({
      surahNumber: b.surahNumber,
      ayahNumber: b.ayahNumber,
      surahName: b.surahName,
      textArabic: b.textArabic,
      textUzbek: b.textUzbek,
      timestampMs: b.timestampMs,
    });
    setBookmarks(getBookmarks());
  };

  const handlePlayAyah = (b: BookmarkType) => {
    const s = surahs.find((item) => item.number === b.surahNumber);
    if (s) playSurah(s, b.ayahNumber);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-28">
      {/* Personal Cabinet Sub-Navigation */}
      {onNavigateCabinet && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {(
            [
              { id: 'profile', label: 'Profil va Statistika' },
              { id: 'favorites', label: 'Sevimlilar' },
              { id: 'history', label: 'Tinglash tarixi' },
              { id: 'settings', label: 'Bildirishnomalar va Sozlamalar' },
              { id: 'admin', label: 'Boshqaruv Markazi' },
            ] as Array<{ id: PrimaryRoute; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigateCabinet(item.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                item.id === 'favorites'
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text-accent)] tabular-nums">
            Shaxsiy kabinet · {bookmarks.length} ta saqlangan oyat
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
            Sevimlilar va Xatcho'plar
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Mutolaa davomida belgilab qo'yilgan oyatlaringiz
          </p>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : bookmarks.length > 0 ? (
        <div className="space-y-4">
          {bookmarks.map((b) => (
            <SurfaceCard key={b.id} padding="md" className="space-y-4">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-bold text-[var(--text-accent)]">
                    {b.surahNumber}:{b.ayahNumber}
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">
                    ·
                  </span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {b.surahName} surasi
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePlayAyah(b)}
                    aria-label="Oyatni tinglash"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--accent-primary)] text-[var(--text-secondary)] hover:text-[var(--text-on-accent)] transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenSurah(b.surahNumber)}
                    aria-label="Suraga o'tish"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:text-[var(--text-accent)] transition-colors"
                  >
                    <BookOpen className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemove(b)}
                    aria-label="Xatcho'pdan o'chirish"
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--state-danger-bg)] text-[var(--text-muted)] hover:text-[var(--state-danger)] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="font-arabic-uthmani text-2xl sm:text-3xl text-[var(--text-primary)] text-right dir-rtl leading-[2.2]">
                {b.textArabic}
              </p>

              {b.textUzbek && (
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {b.textUzbek}
                </p>
              )}
            </SurfaceCard>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Bookmark}
          title="Hozircha xatcho'plar yo'q"
          description="Qur'on o'qiyotganda yoki tinglayotganda xatcho'p belgisini bosib, sevimli oyatlaringizni bu yerga saqlashingiz mumkin."
          actionLabel="114 ta surani ko'rish"
          onAction={() => onNavigateCabinet?.('quran')}
        />
      )}
    </div>
  );
};
