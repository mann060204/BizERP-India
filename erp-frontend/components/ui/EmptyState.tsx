'use client';

import React from 'react';
import Link from 'next/link';
import {
  Inbox,
  SearchX,
  BellOff,
  AlertTriangle,
  Activity,
  RotateCcw,
  Plus,
} from 'lucide-react';

export type EmptyStateVariant =
  | 'no-data'
  | 'no-search'
  | 'no-notifications'
  | 'no-activity'
  | 'error';

const VARIANT_DEFAULTS: Record<
  EmptyStateVariant,
  { icon: React.ComponentType<{ className?: string }>; title: string; description: string; tint: string }
> = {
  'no-data': {
    icon: Inbox,
    title: 'Nothing to show yet.',
    description: 'Your records and activity will appear here once added.',
    tint: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  },
  'no-search': {
    icon: SearchX,
    title: "We couldn't find anything matching your search.",
    description: 'Try adjusting your search keywords or clearing active filters.',
    tint: 'bg-amber-50 text-amber-600 border-amber-100',
  },
  'no-notifications': {
    icon: BellOff,
    title: "You're all caught up!",
    description: 'There are no pending notifications right now.',
    tint: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  },
  'no-activity': {
    icon: Activity,
    title: 'Nothing to show yet. Your activity will appear here.',
    description: 'New transactions and updates will show up here automatically.',
    tint: 'bg-sky-50 text-sky-600 border-sky-100',
  },
  error: {
    icon: AlertTriangle,
    title: 'Unable to load records',
    description: 'There was a problem connecting to the server. Please try again.',
    tint: 'bg-rose-50 text-rose-600 border-rose-100',
  },
};

export default function EmptyState({
  variant = 'no-data',
  icon: CustomIcon,
  title,
  description,
  actionLabel,
  onAction,
  actionHref,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false,
}: {
  variant?: EmptyStateVariant;
  icon?: React.ComponentType<{ className?: string }>;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
}) {
  const preset = VARIANT_DEFAULTS[variant];
  const Icon = CustomIcon || preset.icon;

  return (
    <div
      className={`rounded-2xl text-center flex flex-col items-center justify-center ${
        compact ? 'p-8 sm:p-10' : 'p-12 sm:p-16'
      }`}
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
      }}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      <div
        className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border flex items-center justify-center mb-4 ${preset.tint}`}
      >
        <Icon className="w-6 h-6 sm:w-7 sm:h-7" />
      </div>
      <h3 className="text-slate-900 font-bold text-base sm:text-lg max-w-md">
        {title || preset.title}
      </h3>
      <p className="text-slate-500 text-xs sm:text-sm mt-1.5 max-w-md leading-relaxed">
        {description || preset.description}
      </p>

      {(actionLabel || secondaryActionLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {actionLabel && actionHref && (
            <Link
              href={actionHref}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover text-sm font-semibold transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{actionLabel}</span>
            </Link>
          )}
          {actionLabel && onAction && !actionHref && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary-hover text-sm font-semibold transition shadow-sm"
            >
              {variant === 'error' || variant === 'no-search' ? (
                <RotateCcw className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>{actionLabel}</span>
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
