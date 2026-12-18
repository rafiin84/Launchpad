import type { TranslationKeys } from '../../i18n';
import type { Sentiment } from '../../lib/socialRadar';

export type RadarText = TranslationKeys['radar'];

/** Brand-ish colour per platform (a letter mark — the icon set has no brand logos). */
export const PLATFORM_STYLE: Record<string, { mark: string; tone: string; label: string }> = {
  X: { mark: '𝕏', tone: 'bg-gray-900 text-white', label: 'X' },
  LinkedIn: { mark: 'in', tone: 'bg-[#0a66c2] text-white', label: 'LinkedIn' },
  Reddit: { mark: 'r/', tone: 'bg-[#ff4500] text-white', label: 'Reddit' },
  Facebook: { mark: 'f', tone: 'bg-[#1877f2] text-white', label: 'Facebook' },
  Instagram: { mark: 'IG', tone: 'bg-gradient-to-br from-fuchsia-500 to-orange-400 text-white', label: 'Instagram' },
  YouTube: { mark: '▶', tone: 'bg-[#ff0000] text-white', label: 'YouTube' },
};

export const platformLabel = (p: string) => PLATFORM_STYLE[p]?.label ?? p;

export const SENTIMENT_TONE: Record<Sentiment, { pill: string; dot: string; fill: string; stroke: string }> = {
  Positive: { pill: 'bg-emerald-50 text-emerald-700 ring-emerald-100', dot: 'bg-emerald-400', fill: '#a7f3d0', stroke: '#34d399' },
  Negative: { pill: 'bg-rose-50 text-rose-600 ring-rose-100', dot: 'bg-rose-400', fill: '#fecdd3', stroke: '#fb7185' },
  Neutral: { pill: 'bg-slate-100 text-slate-600 ring-slate-200', dot: 'bg-slate-300', fill: '#e2e8f0', stroke: '#94a3b8' },
};

export const compact = (n: number, locale: string) => n.toLocaleString(locale, { notation: n >= 10_000 ? 'compact' : 'standard', maximumFractionDigits: 1 });

/** "3h ago", "2d ago", else a short date. */
export function ago(iso: string, locale: string, now = Date.now()): string {
  const d = Date.parse(iso);
  if (!Number.isFinite(d)) return '';
  const mins = Math.round((now - d) / 60000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  if (mins < 60) return rtf.format(-Math.max(1, mins), 'minute');
  if (mins < 60 * 24) return rtf.format(-Math.round(mins / 60), 'hour');
  if (mins < 60 * 24 * 7) return rtf.format(-Math.round(mins / 1440), 'day');
  return new Date(d).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** A −100…+100 score as text, with sign. */
export const scoreText = (s: number | null) => (s === null ? '—' : `${s > 0 ? '+' : ''}${s}`);
export const scoreTone = (s: number | null) => (s === null ? 'text-gray-400' : s >= 20 ? 'text-emerald-600' : s <= -20 ? 'text-rose-600' : 'text-amber-600');
