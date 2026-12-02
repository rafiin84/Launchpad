import { LOST_STAGE, WON_STAGE } from '../../lib/dealPipeline';

export const label = (map: Record<string, string>, key: string): string => map[key] ?? (key || '—');

/** Pastel per-column accents, cycled in picklist order; the two closing stages are fixed. */
const STAGE_PALETTE = [
  { dot: 'bg-sky-400', tint: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-100' },
  { dot: 'bg-indigo-400', tint: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-100' },
  { dot: 'bg-violet-400', tint: 'bg-violet-50', text: 'text-violet-700', border: 'border-violet-100' },
  { dot: 'bg-amber-400', tint: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-100' },
  { dot: 'bg-orange-400', tint: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-100' },
  { dot: 'bg-teal-400', tint: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-100' },
  { dot: 'bg-cyan-400', tint: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-100' },
];
const WON = { dot: 'bg-emerald-500', tint: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-100' };
const LOST = { dot: 'bg-gray-400', tint: 'bg-gray-100', text: 'text-gray-600', border: 'border-gray-200' };

export function stageStyle(stage: string, stages: string[]) {
  if (stage === WON_STAGE) return WON;
  if (stage === LOST_STAGE) return LOST;
  const i = stages.filter(s => s !== WON_STAGE && s !== LOST_STAGE).indexOf(stage);
  return STAGE_PALETTE[(i < 0 ? 0 : i) % STAGE_PALETTE.length];
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';
}

export function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fileName;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
