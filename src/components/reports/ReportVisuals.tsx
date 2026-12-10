import { useId } from 'react';
import {
  Bar, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis,
} from 'recharts';
import { cn } from '../../lib/cn';
import { AXIS, BAND_STYLE, FILLS, GRID, STROKES, runwayBand } from './reportTheme';

/**
 * The richer report visuals — treemap, deployment chart with a running total,
 * leaderboards, the MOIC gauge, value-creation bars and runway rings. Same
 * pastel palette as ReportCharts (reportTheme.ts); text stays dark for contrast.
 */

export interface Datum { label: string; value: number; count?: number }

function Tip({ active, payload, format, countLabel }: {
  active?: boolean; payload?: Array<{ dataKey?: string; value?: number; payload?: Datum & { cumulative?: number } }>;
  format: (n: number) => string; countLabel?: (n: number) => string;
}) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="bg-white ring-1 ring-gray-100 rounded-xl shadow-lg px-3 py-2 text-xs">
      <p className="font-semibold text-gray-900">{p.label}</p>
      <p className="text-gray-600 tabular-nums">{format(p.value)}</p>
      {p.count !== undefined && countLabel && <p className="text-gray-400">{countLabel(p.count)}</p>}
    </div>
  );
}

// ─── Treemap ────────────────────────────────────────────────────────────────

interface TileProps {
  x?: number; y?: number; width?: number; height?: number; index?: number; depth?: number; name?: string; value?: number;
  total: number; format: (n: number) => string;
}

function TreemapTile({ x = 0, y = 0, width = 0, height = 0, index = 0, depth = 0, name = '', value = 0, total, format }: TileProps) {
  if (depth !== 1) return null;
  const pad = 3;
  const w = Math.max(0, width - pad * 2);
  const h = Math.max(0, height - pad * 2);
  const roomy = w > 90 && h > 54;
  const fits = w > 52 && h > 30;
  const maxChars = Math.floor(w / 8);
  return (
    <g>
      <rect x={x + pad} y={y + pad} width={w} height={h} rx={14} ry={14} fill={FILLS[index % FILLS.length]} />
      {fits && (
        <text x={x + pad + 12} y={y + pad + 22} fontSize={roomy ? 13 : 11} fontWeight={600} fill="#1f2937">
          {name.length > maxChars ? `${name.slice(0, Math.max(3, maxChars - 1))}…` : name}
        </text>
      )}
      {roomy && (
        <>
          <text x={x + pad + 12} y={y + pad + 40} fontSize={12} fill="#475569">{format(value)}</text>
          <text x={x + pad + w - 12} y={y + pad + h - 12} fontSize={22} fontWeight={700} fill="#1f2937" fillOpacity={0.55} textAnchor="end">
            {total > 0 ? `${Math.round((value / total) * 100)}%` : ''}
          </text>
        </>
      )}
    </g>
  );
}

/** Capital by group as proportional tiles — the biggest share is the biggest block. */
export function CapitalTreemap({ data, format, height = 300 }: { data: Datum[]; format: (n: number) => string; height?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const nodes = data.filter(d => d.value > 0).map(d => ({ name: d.label, size: d.value }));
  if (nodes.length === 0) return <p className="text-sm text-gray-500">—</p>;
  return (
    <div style={{ height }} role="img" aria-label={data.map(d => `${d.label} ${format(d.value)}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%">
        <Treemap data={nodes} dataKey="size" nameKey="name" aspectRatio={1.6} isAnimationActive={false}
          content={<TreemapTile total={total} format={format} />} />
      </ResponsiveContainer>
    </div>
  );
}

// ─── Deployment over time ───────────────────────────────────────────────────

/** Capital per year as columns, with the running total drawn over them. */
export function DeploymentChart({ data, format, countLabel, cumulativeLabel, height = 260 }: {
  data: Datum[]; format: (n: number) => string; countLabel?: (n: number) => string; cumulativeLabel: string; height?: number;
}) {
  const gid = useId().replace(/:/g, '');
  const rows = data.reduce<Array<Datum & { cumulative: number }>>(
    (acc, d) => [...acc, { ...d, cumulative: (acc[acc.length - 1]?.cumulative ?? 0) + d.value }], []);
  return (
    <div style={{ height }} role="img" aria-label={rows.map(d => `${d.label} ${format(d.value)}`).join(', ')}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 24, right: 8, left: 8, bottom: 0 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#c7d2fe" />
              <stop offset="100%" stopColor="#eef2ff" />
            </linearGradient>
          </defs>
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: GRID }} tick={{ fontSize: 11, fill: AXIS }} />
          <YAxis yAxisId="bars" hide domain={[0, 'dataMax']} />
          <YAxis yAxisId="run" hide orientation="right" domain={[0, 'dataMax']} />
          <Tooltip cursor={{ fill: '#f8fafc' }} content={<Tip format={format} countLabel={countLabel} />} />
          <Bar yAxisId="bars" dataKey="value" fill={`url(#${gid})`} radius={[12, 12, 4, 4]} maxBarSize={48} isAnimationActive={false}>
            <LabelList dataKey="value" position="top" formatter={(v: unknown) => format(Number(v))} style={{ fontSize: 11, fill: '#64748b' }} />
          </Bar>
          <Line yAxisId="run" type="monotone" dataKey="cumulative" name={cumulativeLabel} stroke={STROKES[4]} strokeWidth={2.5}
            dot={{ r: 3.5, fill: '#fff', stroke: STROKES[4], strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Leaderboard ────────────────────────────────────────────────────────────

/** Ranked groups with their share of the total — easier to read than an axis chart. */
export function Leaderboard({ data, format, countLabel }: { data: Datum[]; format: (n: number) => string; countLabel?: (n: number) => string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const max = Math.max(0, ...data.map(d => d.value));
  if (data.length === 0) return <p className="text-sm text-gray-500">—</p>;
  return (
    <ol className="space-y-3">
      {data.map((d, i) => (
        <li key={d.label} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
          <span className="row-span-2 w-6 h-6 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600 flex items-center justify-center tabular-nums">{i + 1}</span>
          <span className="text-sm font-medium text-gray-800 truncate">{d.label}</span>
          <span className="text-sm font-semibold text-gray-900 tabular-nums text-right">{format(d.value)}</span>
          <span className="h-2 rounded-full bg-gray-100 overflow-hidden">
            <span className="block h-full rounded-full" style={{ width: `${max > 0 ? Math.max(2, (d.value / max) * 100) : 0}%`, background: FILLS[i % FILLS.length] }} />
          </span>
          <span className="text-[11px] text-gray-500 tabular-nums text-right whitespace-nowrap">
            {total > 0 ? `${Math.round((d.value / total) * 100)}%` : '—'}{d.count !== undefined && countLabel ? ` · ${countLabel(d.count)}` : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}

// ─── Capital ladder ─────────────────────────────────────────────────────────

/** A few capital figures side by side as proportional bars. */
export function CapitalLadder({ rows, format }: { rows: Array<{ label: string; value: number; fill: string; strong?: boolean }>; format: (n: number) => string }) {
  const max = Math.max(0, ...rows.map(r => r.value));
  return (
    <ul className="space-y-3">
      {rows.map(r => (
        <li key={r.label}>
          <div className="flex items-baseline justify-between gap-3 text-xs mb-1">
            <span className={cn(r.strong ? 'font-semibold text-gray-900' : 'text-gray-500')}>{r.label}</span>
            <span className={cn('tabular-nums', r.strong ? 'font-bold text-gray-900' : 'font-medium text-gray-700')}>{format(r.value)}</span>
          </div>
          <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${max > 0 ? Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100) : 0}%`, background: r.fill }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ─── MOIC gauge ─────────────────────────────────────────────────────────────

/** A half-ring from 0x to 3x with a tick at 1x (money back). */
export function MoicGauge({ moic, label, empty }: { moic: number | null; label: string; empty: string }) {
  const R = 80; const C = Math.PI * R; const MAX = 3;
  const frac = moic === null ? 0 : Math.min(1, Math.max(0, moic / MAX));
  const tone = moic === null ? '#e5e7eb' : moic >= 1 ? STROKES[2] : STROKES[5];
  // 1x sits a third of the way round the arc.
  const tick = Math.PI * (1 - 1 / MAX);
  return (
    <div className="relative w-full max-w-[15rem] mx-auto" role="img" aria-label={`${label} ${moic === null ? empty : `${moic.toFixed(2)}x`}`}>
      <svg viewBox="0 0 200 116" className="w-full">
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#f1f5f9" strokeWidth={16} strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={tone} strokeWidth={16} strokeLinecap="round"
          strokeDasharray={`${C * frac} ${C}`} />
        <line x1={100 + Math.cos(tick) * 64} y1={100 - Math.sin(tick) * 64} x2={100 + Math.cos(tick) * 96} y2={100 - Math.sin(tick) * 96}
          stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="2 2" />
        <text x={100 + Math.cos(tick) * 104} y={100 - Math.sin(tick) * 104} fontSize={9} fill="#94a3b8" textAnchor="end">1x</text>
        <text x={20} y={114} fontSize={9} fill="#94a3b8" textAnchor="middle">0x</text>
        <text x={180} y={114} fontSize={9} fill="#94a3b8" textAnchor="middle">3x+</text>
      </svg>
      <div className="absolute inset-x-0 bottom-3 text-center">
        <p className={cn('font-bold tracking-tight tabular-nums', moic === null ? 'text-base text-gray-400' : 'text-4xl text-gray-900')}>
          {moic === null ? empty : `${moic.toFixed(2)}x`}
        </p>
        <p className="text-[11px] text-gray-500">{label}</p>
      </div>
    </div>
  );
}

// ─── Runway ring ────────────────────────────────────────────────────────────

/** Months of runway as a ring that fills up to two years. */
export function RunwayRing({ months, unit, locale }: { months: number | null; unit: string; locale: string }) {
  const R = 30; const C = 2 * Math.PI * R; const CAP = 24;
  const band = runwayBand(months);
  const frac = months === null ? 0 : Math.min(1, Math.max(0.03, months / CAP));
  return (
    <div className="relative w-[84px] h-[84px] flex-shrink-0">
      <svg viewBox="0 0 76 76" className="w-full h-full -rotate-90">
        <circle cx={38} cy={38} r={R} fill="none" stroke="#f1f5f9" strokeWidth={8} />
        <circle cx={38} cy={38} r={R} fill="none" stroke={BAND_STYLE[band].ring} strokeWidth={8} strokeLinecap="round"
          strokeDasharray={`${C * frac} ${C}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={cn('text-lg font-bold tabular-nums leading-none', months === null ? 'text-gray-300' : 'text-gray-900')}>
          {months === null ? '—' : months.toLocaleString(locale, { maximumFractionDigits: months < 10 ? 1 : 0 })}
        </span>
        <span className="text-[10px] text-gray-500 mt-0.5">{unit}</span>
      </div>
    </div>
  );
}
