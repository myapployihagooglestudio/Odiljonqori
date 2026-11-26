/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Listening & Reading History View (Personal Cabinet)
 */

import React, { useState, useEffect } from 'react';
import { Play, Trash2, Clock, BookOpen } from 'lucide-react';
import { ListeningHistoryItem, Surah } from '../types/quran';
import {
  getListeningHistory,
  clearListeningHistory,
  getAllSurahs,
  fetchCloudUserHistory,
} from '../services/storageService';
import { auth } from '../services/firebase';
import { useAudio } from '../context/AudioContext';
import { SurfaceCard, EmptyState, LoadingSkeleton } from '../components/ui/DesignPrimitives';
import { PrimaryRoute } from '../components/common/Header';

interface HistoryViewProps {
  onOpenSurah: (num: number) => void;
  onNavigateCabinet?: (tab: PrimaryRoute) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  onOpenSurah,
  onNavigateCabinet,
}) => {
  const [history, setHistory] = useState<ListeningHistoryItem[]>([]);
  const [surahs, setSurahs] = useState<Surah[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);
  const { playSurah, seekTo } = useAudio();

  useEffect(() => {
    let active = true;
    const loadHistory = auth?.currentUser
      ? fetchCloudUserHistory(auth.currentUser.uid)
      : Promise.resolve(getListeningHistory());

    Promise.all([loadHistory, getAllSurahs()]).then(([hist, sList]) => {
      if (active) {
        setHistory(hist);
        setSurahs(sList);
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleConfirmClear = () => {
    clearListeningHistory();
    setHistory([]);
    setConfirmClear(false);
  };

  const handleResume = (item: ListeningHistoryItem) => {
    const s = surahs.find((itemSurah) => itemSurah.number === item.surahNumber);
    if (s) {
      playSurah(s, item.ayahNumber).then(() => {
        if (item.positionSeconds > 0) seekTo(item.positionSeconds);
      });
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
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
                item.id === 'history'
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text-accent)] tabular-nums">
            Shaxsiy kabinet · {history.length} ta yozuv
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)]">
            Tinglash va mutolaa tarixi
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Oxirgi tinglangan suralar va to'xtalgan joylaringiz
          </p>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            {confirmClear ? (
              <>
                <button
                  type="button"
                  onClick={handleConfirmClear}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[var(--state-danger-bg)] border border-[var(--state-danger)]/40 text-xs font-bold text-[var(--state-danger)]"
                >
                  Ha, tozalash
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-3.5 rounded-xl surface-card text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Bekor qilish
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-3.5 rounded-xl surface-card hover:border-[var(--state-danger)]/40 text-xs font-semibold text-[var(--state-danger)] inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Tarixni tozalash</span>
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : history.length > 0 ? (
        <SurfaceCard padding="none" className="divide-y divide-[var(--border-subtle)] overflow-hidden">
          {history.map((item) => (
            <div
              key={item.id}
              className="px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--bg-surface-hover)]/60 transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center font-mono text-xs font-bold tabular-nums text-[var(--text-accent)] shrink-0">
                  {item.surahNumber}
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {item.surahName} surasi{' '}
                    <span className="font-arabic-uthmani font-normal text-base text-[var(--text-accent)] ml-1">
                      {item.surahNameArabic}
                    </span>
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                    {item.ayahNumber}-oyat · {formatTime(item.positionSeconds)} ·{' '}
                    {new Date(item.timestamp).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="w-24 h-1.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden hidden sm:block">
                  <div
                    className="h-full bg-[var(--accent-primary)] rounded-full"
                    style={{ width: `${Math.max(4, item.percent)}%` }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => onOpenSurah(item.surahNumber)}
                  aria-label="Surani o'qish"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <BookOpen className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleResume(item)}
                  className="min-h-[40px] px-4 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold inline-flex items-center gap-1.5 tactile-press whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Davom ({item.percent}%)</span>
                </button>
              </div>
            </div>
          ))}
        </SurfaceCard>
      ) : (
        <EmptyState
          icon={Clock}
          title="Tinglash tarixi bo'sh"
          description="Suralarni tinglashni boshlaganingizda, to'xtagan joyingiz avtomatik ravishda bu yerda saqlanadi."
          actionLabel="Tilovatlarni ochish"
          onAction={() => onNavigateCabinet?.('audio')}
        />
      )}
    </div>
  );
};
