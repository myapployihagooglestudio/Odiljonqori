/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * ODILJON QORI — Phase 01 Reusable UI Primitives & State Components
 */

import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, CheckCircle2, X, ChevronRight, type LucideIcon } from 'lucide-react';
import { MOTION_EASE, MOTION_SPRINGS, triggerHaptic } from '../../design-system/motion';

/* -------------------------------------------------------------------------- */
/* SurfaceCard — Single-elevation card with crisp hairline boundary           */
/* -------------------------------------------------------------------------- */
interface SurfaceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  elevated?: boolean;
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

export const SurfaceCard: React.FC<SurfaceCardProps> = ({
  elevated = false,
  interactive = false,
  padding = 'md',
  className = '',
  children,
  ...rest
}) => {
  const padClass =
    padding === 'none'
      ? ''
      : padding === 'sm'
      ? 'p-4'
      : padding === 'lg'
      ? 'p-6 sm:p-8'
      : 'p-5 sm:p-6';

  return (
    <div
      className={`rounded-2xl transition-colors duration-200 ${
        elevated ? 'surface-elevated' : 'surface-card'
      } ${
        interactive
          ? 'cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] tactile-press'
          : ''
      } ${padClass} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* SectionHeader — Editorial heading with optional single action              */
/* -------------------------------------------------------------------------- */
interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  eyebrow?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  actionLabel,
  onAction,
  eyebrow,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
    <div className="space-y-1 min-w-0">
      {eyebrow && (
        <p className="text-xs font-semibold tracking-wide text-[var(--text-accent)]">
          {eyebrow}
        </p>
      )}
      <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
        {title}
      </h2>
      {subtitle && (
        <p className="text-sm text-[var(--text-muted)] max-w-2xl leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-accent)] hover:opacity-80 transition-opacity whitespace-nowrap shrink-0 self-start sm:self-auto min-h-[40px]"
      >
        <span>{actionLabel}</span>
        <ChevronRight className="w-4 h-4" />
      </button>
    )}
  </div>
);

/* -------------------------------------------------------------------------- */
/* SegmentedControl — Accessible animated interactive tab/filter control      */
/* -------------------------------------------------------------------------- */
export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (val: T) => void;
  layoutId: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  className = '',
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] overflow-x-auto max-w-full scrollbar-none ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => {
              triggerHaptic('light');
              onChange(opt.id);
            }}
            className={`relative px-3.5 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              active
                ? 'text-[var(--text-on-accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={MOTION_SPRINGS.navIndicator}
                className="absolute inset-0 rounded-lg bg-[var(--accent-primary)] shadow-sm"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <span>{opt.label}</span>
              {typeof opt.count === 'number' && (
                <span className="tabular-nums opacity-75 text-[11px]">({opt.count})</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* BottomSheet — Detent-based mobile/desktop glass sheet drawer               */
/* -------------------------------------------------------------------------- */
interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 32 }}
            transition={{ duration: 0.24, ease: MOTION_EASE.expoOut }}
            className="relative z-10 w-full sm:max-w-xl max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--bg-surface-elevated)] border border-[var(--border-default)] shadow-2xl overflow-hidden"
          >
            {/* Mobile drag handle */}
            <div className="sm:hidden flex justify-center pt-3 pb-1">
              <span className="w-10 h-1 rounded-full bg-[var(--border-strong)]" />
            </div>

            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-[var(--border-subtle)]">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] truncate">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Yopish"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

/* -------------------------------------------------------------------------- */
/* ProgressRing — Clean SVG circular indicator with tabular center value      */
/* -------------------------------------------------------------------------- */
interface ProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  percent,
  size = 64,
  strokeWidth = 5,
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-500"
        />
      </svg>
      <span className="absolute text-xs font-bold tabular-nums text-[var(--text-primary)]">
        {label ?? `${Math.round(clamped)}%`}
      </span>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* EmptyState, LoadingSkeleton & FeedbackBanner                               */
/* -------------------------------------------------------------------------- */
interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <SurfaceCard padding="lg" className="text-center flex flex-col items-center justify-center py-14">
    <div className="w-12 h-12 rounded-2xl bg-[var(--accent-primary-soft)] text-[var(--text-accent)] flex items-center justify-center mb-4">
      <Icon className="w-6 h-6" />
    </div>
    <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
    <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-md leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 px-5 py-2.5 min-h-[42px] rounded-xl bg-[var(--accent-primary)] text-[var(--text-on-accent)] text-sm font-semibold hover:opacity-90 tactile-press"
      >
        {actionLabel}
      </button>
    )}
  </SurfaceCard>
);

export const LoadingSkeleton: React.FC<{ rows?: number; grid?: boolean }> = ({
  rows = 6,
  grid = false,
}) => (
  <div className={grid ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4' : 'space-y-3'}>
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="rounded-2xl p-5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse space-y-3"
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[var(--bg-surface-hover)]" />
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-32 rounded bg-[var(--bg-surface-hover)]" />
              <div className="h-2.5 w-24 rounded bg-[var(--bg-surface-hover)]" />
            </div>
          </div>
          <div className="h-6 w-16 rounded bg-[var(--bg-surface-hover)]" />
        </div>
        <div className="h-2.5 w-full rounded bg-[var(--bg-surface-hover)]" />
      </div>
    ))}
  </div>
);

export const FeedbackBanner: React.FC<{
  type: 'success' | 'error' | 'info';
  message: string;
  onDismiss?: () => void;
}> = ({ type, message, onDismiss }) => {
  const styles =
    type === 'error'
      ? 'bg-[var(--state-danger-bg)] border-[var(--state-danger)]/35 text-[var(--state-danger)]'
      : type === 'success'
      ? 'bg-[var(--state-success-bg)] border-[var(--state-success)]/35 text-[var(--state-success)]'
      : 'bg-[var(--accent-primary-soft)] border-[var(--border-default)] text-[var(--text-primary)]';

  return (
    <div role="status" className={`rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3 ${styles}`}>
      <div className="flex items-start gap-2.5">
        {type === 'error' ? (
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
        )}
        <span className="leading-relaxed">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Yopish"
          className="opacity-70 hover:opacity-100 p-0.5"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
