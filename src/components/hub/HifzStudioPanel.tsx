/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Hifz & Spaced-Repetition Muroja'a Studio
 * Supports Surah & Ayah-level progress, personal daily goal, spaced repetition queue,
 * and automatic Firestore sync for signed-in accounts.
 */

import React, { useState, useMemo } from 'react';
import {
  GraduationCap,
  Check,
  RotateCw,
  Plus,
  Minus,
  CalendarClock,
  Target,
  BookOpen,
} from 'lucide-react';
import { INITIAL_SURAHS_CATALOG } from '../../data/surahsCatalog';
import {
  getHifzRecords,
  saveHifzRecord,
  getHifzPlan,
  saveHifzPlan,
  SPACED_REPETITION_DAYS,
} from '../../services/storageService';
import type { HifzPlanConfig, HifzSurahRecord } from '../../types/quran';
import { SurfaceCard, ProgressRing } from '../ui/DesignPrimitives';
import { triggerHaptic } from '../../design-system/motion';

interface HifzStudioPanelProps {
  onOpenSurah: (surahNumber: number) => void;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const HifzStudioPanel: React.FC<HifzStudioPanelProps> = ({ onOpenSurah }) => {
  const [records, setRecords] = useState<Record<number, HifzSurahRecord>>(() => getHifzRecords());
  const [plan, setPlan] = useState<HifzPlanConfig>(() => getHifzPlan());
  const [filter, setFilter] = useState<'due' | 'juz30' | 'all' | 'in_progress' | 'memorized'>('juz30');
  const [editingSurahNum, setEditingSurahNum] = useState<number | null>(null);

  const now = Date.now();

  const summary = useMemo(() => {
    const list = Object.values(records);
    const memorizedSurahs = list.filter((r) => r.status === 'memorized').length;
    const activeSurahs = list.filter(
      (r) => r.status === 'in_progress' || r.status === 'review'
    ).length;
    const memorizedAyahs = list.reduce((sum, r) => sum + (r.memorizedAyahs || 0), 0);
    const dueSurahs = list
      .filter((r) => r.status !== 'none' && r.nextReviewAt !== null && r.nextReviewAt <= now)
      .sort((a, b) => (a.nextReviewAt || 0) - (b.nextReviewAt || 0));
    return { memorizedSurahs, activeSurahs, memorizedAyahs, dueSurahs };
  }, [records, now]);

  const updatePlan = (patch: Partial<HifzPlanConfig>) => {
    setPlan((prev) => {
      const next = { ...prev, ...patch };
      saveHifzPlan(next);
      return next;
    });
  };

  const handleAdjustAyahs = (surahNumber: number, ayahCount: number, nextCount: number) => {
    triggerHaptic('light');
    const clamped = Math.max(0, Math.min(ayahCount, nextCount));
    const existing = records[surahNumber];
    const delta = clamped - (existing?.memorizedAyahs || 0);

    const status =
      clamped === 0
        ? 'none'
        : clamped >= ayahCount
        ? 'memorized'
        : 'in_progress';

    const nextRecord: HifzSurahRecord = {
      surahNumber,
      status,
      memorizedAyahs: clamped,
      reviewStage: existing?.reviewStage ?? 0,
      lastReviewedAt: clamped > 0 ? Date.now() : null,
      nextReviewAt:
        clamped > 0
          ? Date.now() + SPACED_REPETITION_DAYS[existing?.reviewStage ?? 0] * DAY_MS
          : null,
      notes: existing?.notes,
    };

    const updated = saveHifzRecord(nextRecord);
    setRecords({ ...updated });

    if (delta > 0) {
      updatePlan({ todayMemorizedAyahs: plan.todayMemorizedAyahs + delta });
    }
  };

  const handleCompleteReview = (surahNumber: number) => {
    triggerHaptic('success');
    const existing = records[surahNumber];
    if (!existing) return;
    const nextStage = Math.min(SPACED_REPETITION_DAYS.length - 1, (existing.reviewStage || 0) + 1);
    const intervalDays = SPACED_REPETITION_DAYS[nextStage];
    const nextRecord: HifzSurahRecord = {
      ...existing,
      reviewStage: nextStage,
      lastReviewedAt: Date.now(),
      nextReviewAt: Date.now() + intervalDays * DAY_MS,
    };
    const updated = saveHifzRecord(nextRecord);
    setRecords({ ...updated });
  };

  const handleNeedsResetReview = (surahNumber: number) => {
    triggerHaptic('light');
    const existing = records[surahNumber];
    if (!existing) return;
    const nextRecord: HifzSurahRecord = {
      ...existing,
      status: existing.status === 'memorized' ? 'review' : existing.status,
      reviewStage: 0,
      lastReviewedAt: Date.now(),
      nextReviewAt: Date.now() + SPACED_REPETITION_DAYS[0] * DAY_MS,
    };
    const updated = saveHifzRecord(nextRecord);
    setRecords({ ...updated });
  };

  const visibleSurahs = useMemo(() => {
    if (filter === 'due') {
      const dueSet = new Set(summary.dueSurahs.map((d) => d.surahNumber));
      return INITIAL_SURAHS_CATALOG.filter((s) => dueSet.has(s.number));
    }
    return INITIAL_SURAHS_CATALOG.filter((s) => {
      const rec = records[s.number];
      if (filter === 'juz30') return s.number >= 78;
      if (filter === 'memorized') return rec?.status === 'memorized';
      if (filter === 'in_progress')
        return rec?.status === 'in_progress' || rec?.status === 'review';
      return true;
    });
  }, [records, filter, summary.dueSurahs]);

  const dailyGoalPct = Math.min(
    100,
    Math.round((plan.todayMemorizedAyahs / Math.max(1, plan.dailyAyahGoal)) * 100)
  );

  return (
    <div className="space-y-6">
      {/* Top 3-Column Hifz Plan & Spaced Repetition Dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Daily Goal & Counter */}
        <SurfaceCard elevated padding="md" className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5" />
                <span>Kunlik Hifz rejasi</span>
              </p>
              <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                Bugungi oyat maqsadi
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                {plan.todayMemorizedAyahs} / {plan.dailyAyahGoal} oyat bajarildi
              </p>
            </div>
            <ProgressRing percent={dailyGoalPct} size={62} strokeWidth={4.5} label={`${dailyGoalPct}%`} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Kunlik maqsad:</span>
              <div className="inline-flex items-center rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  aria-label="Kunlik maqsadni kamaytirish"
                  onClick={() => updatePlan({ dailyAyahGoal: Math.max(1, plan.dailyAyahGoal - 1) })}
                  className="w-8 h-8 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 font-bold tabular-nums text-[var(--text-primary)]">
                  {plan.dailyAyahGoal} oyat
                </span>
                <button
                  type="button"
                  aria-label="Kunlik maqsadni oshirish"
                  onClick={() => updatePlan({ dailyAyahGoal: Math.min(50, plan.dailyAyahGoal + 1) })}
                  className="w-8 h-8 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                updatePlan({ todayMemorizedAyahs: plan.todayMemorizedAyahs + 1 });
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold tactile-press"
            >
              +1 oyat qo&apos;shish
            </button>
          </div>
        </SurfaceCard>

        {/* Overall Quran Mastery */}
        <SurfaceCard padding="md" className="lg:col-span-4 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-[var(--text-muted)]">Umumiy yodlash natijasi</p>
              <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1">
                {summary.memorizedSurahs} / 114 sura
              </p>
            </div>
            <ProgressRing percent={(summary.memorizedSurahs / 114) * 100} size={56} />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-[var(--border-subtle)] text-xs tabular-nums">
            <div className="p-2.5 rounded-xl bg-[var(--bg-surface-muted)]">
              <span className="text-[var(--text-muted)] block">Yodlangan oyatlar</span>
              <strong className="text-sm text-[var(--text-primary)]">
                {summary.memorizedAyahs} / 6236
              </strong>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--bg-surface-muted)]">
              <span className="text-[var(--text-muted)] block">Jarayonda / Muroja&apos;a</span>
              <strong className="text-sm text-[var(--text-accent)]">
                {summary.activeSurahs} ta sura
              </strong>
            </div>
          </div>
        </SurfaceCard>

        {/* Spaced Repetition Due Queue */}
        <SurfaceCard padding="md" className="lg:col-span-3 flex flex-col justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[var(--text-accent)] inline-flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Muroja&apos;a jadvali</span>
            </p>
            <p className="text-2xl font-extrabold tabular-nums text-[var(--text-primary)] mt-1">
              {summary.dueSurahs.length} ta sura
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
              Oraliq takrorlash: 1, 3, 7, 14, 30, 60 kunlik ilmiy sikl
            </p>
          </div>

          <button
            type="button"
            onClick={() => setFilter('due')}
            className="min-h-[38px] px-3 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
          >
            Bugungi navbatni ko&apos;rish ({summary.dueSurahs.length})
          </button>
        </SurfaceCard>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
          {(
            [
              { id: 'juz30', label: '30-juz (37 sura)' },
              { id: 'due', label: `Bugun muroja'a (${summary.dueSurahs.length})` },
              { id: 'in_progress', label: `Jarayonda (${summary.activeSurahs})` },
              { id: 'memorized', label: `Yodlangan (${summary.memorizedSurahs})` },
              { id: 'all', label: 'Barcha 114 sura' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                filter === f.id
                  ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                  : 'surface-card text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Oyat sonini aniq belgilash uchun sura kartasidagi <strong className="text-[var(--text-primary)]">Oyatlar</strong> tugmasini bosing
        </p>
      </div>

      {/* Surah & Ayah Progress Grid */}
      {visibleSurahs.length === 0 ? (
        <SurfaceCard padding="lg" className="text-center space-y-2">
          <p className="text-sm font-bold text-[var(--text-primary)]">
            {filter === 'due'
              ? "Bugungi muroja'a navbatingiz bo'sh — barcha takrorlashlar o'z vaqtida bajarilgan!"
              : "Ushbu filtr bo'yicha sura topilmadi."}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            30-juz yoki barcha 114 suradan birini tanlab yodlash progressini belgilang.
          </p>
        </SurfaceCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleSurahs.map((surah) => {
            const rec = records[surah.number];
            const memAyahs = rec?.memorizedAyahs || 0;
            const pct = Math.round((memAyahs / surah.ayahCount) * 100);
            const isDue =
              Boolean(rec && rec.status !== 'none' && rec.nextReviewAt && rec.nextReviewAt <= now);
            const isExpanded = editingSurahNum === surah.number;

            return (
              <SurfaceCard
                key={surah.number}
                padding="sm"
                className={`space-y-3 ${
                  rec?.status === 'memorized'
                    ? 'border-[var(--state-success)]/45'
                    : isDue
                    ? 'border-[var(--state-warning)]/50'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono tabular-nums font-bold text-[var(--text-accent)]">
                        {surah.number}.
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenSurah(surah.number)}
                        className="text-sm font-bold text-[var(--text-primary)] hover:text-[var(--text-accent)] truncate text-left"
                      >
                        {surah.nameUzbek}
                      </button>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                      {memAyahs} / {surah.ayahCount} oyat ({pct}%)
                      {rec?.nextReviewAt ? (
                        <>
                          {' '}
                          ·{' '}
                          <span className={isDue ? 'text-[var(--state-warning)] font-semibold' : ''}>
                            {isDue
                              ? "Muroja'a vaqti keldi"
                              : `Keyingi: ${new Date(rec.nextReviewAt).toLocaleDateString()}`}
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleAdjustAyahs(
                        surah.number,
                        surah.ayahCount,
                        rec?.status === 'memorized' ? 0 : surah.ayahCount
                      )
                    }
                    aria-label={`${surah.nameUzbek} to'liq yodlangan deb belgilash`}
                    className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center shrink-0 transition-colors tactile-press ${
                      rec?.status === 'memorized'
                        ? 'bg-[var(--state-success-bg)] border-[var(--state-success)]/40 text-[var(--state-success)]'
                        : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-accent)]'
                    }`}
                  >
                    {rec?.status === 'memorized' ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <GraduationCap className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="h-1.5 rounded-full bg-[var(--bg-surface-muted)] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      rec?.status === 'memorized'
                        ? 'bg-[var(--state-success)]'
                        : 'bg-[var(--accent-primary)]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Actions Row */}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingSurahNum(isExpanded ? null : surah.number)
                      }
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Oyatlar ({memAyahs})
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSurah(surah.number)}
                      aria-label="Surani ochish"
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-accent)] inline-flex items-center gap-1"
                    >
                      <BookOpen className="w-3 h-3" />
                      <span>Matn</span>
                    </button>
                  </div>

                  {rec && rec.status !== 'none' && (
                    <button
                      type="button"
                      onClick={() => handleCompleteReview(surah.number)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-[var(--accent-primary-soft)] text-[var(--text-accent)] text-[11px] font-bold inline-flex items-center gap-1 tactile-press"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>Takrorladim</span>
                    </button>
                  )}
                </div>

                {/* Expandable Exact Ayah-Level Progress Stepper */}
                {isExpanded && (
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-muted)]">Yodlangan oyatlar soni</span>
                      <span className="font-mono font-bold tabular-nums text-[var(--text-primary)]">
                        {memAyahs} / {surah.ayahCount}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={`${surah.nameUzbek} yodlangan oyatlar`}
                      min={0}
                      max={surah.ayahCount}
                      value={memAyahs}
                      onChange={(e) =>
                        handleAdjustAyahs(surah.number, surah.ayahCount, Number(e.target.value))
                      }
                      className="w-full gold-slider"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleAdjustAyahs(surah.number, surah.ayahCount, memAyahs - 1)
                          }
                          className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-muted)] text-xs font-bold text-[var(--text-primary)]"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAdjustAyahs(surah.number, surah.ayahCount, memAyahs + 1)
                          }
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-xs font-bold"
                        >
                          +1 oyat
                        </button>
                      </div>
                      {rec && rec.reviewStage > 0 && (
                        <button
                          type="button"
                          onClick={() => handleNeedsResetReview(surah.number)}
                          className="text-[11px] text-[var(--state-warning)] hover:underline"
                        >
                          Qayta mustahkamlash
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </SurfaceCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
