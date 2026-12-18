import type { TranslationKeys } from '../../i18n';
import { UNITS, type Ratio, type StatementKind, type Unit } from '../../lib/financeStatements';

export type StText = TranslationKeys['statements'];

export const lineLabel = (st: StText, key: string): string => st.lines[key] ?? key;
export const kindLabel = (st: StText, kind: StatementKind): string => st[kind];

/** A figure in the chosen display unit: whole numbers once they reach four digits, else two decimals (like a printed statement). */
export function formatScaled(v: number | null | undefined, unit: Unit, locale: string): string {
  if (typeof v !== 'number') return '—';
  const x = v / UNITS[unit];
  return x.toLocaleString(locale, { maximumFractionDigits: Math.abs(x) >= 1000 ? 0 : 2, minimumFractionDigits: 0 });
}

export function formatRatio(r: Ratio | undefined, locale: string): string {
  if (!r || r.value === null) return '—';
  return r.unit === '%' ? `${r.value.toLocaleString(locale, { maximumFractionDigits: 2 })}%` : `${r.value.toLocaleString(locale, { maximumFractionDigits: 2 })}x`;
}

/** Figures exactly as the document printed them (no unit applied). */
export const formatRaw = (v: number | null | undefined, locale: string) =>
  typeof v === 'number' ? v.toLocaleString(locale, { maximumFractionDigits: 2 }) : '—';
