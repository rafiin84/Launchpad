import { useId } from 'react';
import {
  Bar, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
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

// ─── Allocation ─────────────────────────────────────────────────────────────

/**
 * Capital by group: one segmented bar for the overall mix, then every group with
 * its full name, amount and share — nothing is cut off, however long the name.
 */
export function Allocation({ data, format, countLabel, columns = 2 }: {
  data: Datum[]; format: (n: number) => string; countLabel?: (n: number) => string; columns?: 1 | 2;
}) {
  const rows = [...data].sort((x, y) => y.value - x.value);
  const total = rows.reduce((s, d) => s + d.value, 0);
  if (rows.length === 0) return <p className="text-sm text-gray-500">—</p>;
  const share = (v: number) => (total > 0 ? (v / total) * 100 : 0);
  return (
    <div>
      <div className="flex h-4 rounded-full overflow-hidden gap-[3px]" role="img"
        aria-label={rows.map(d => `${d.label} ${Math.round(share(d.value))}%`).join(', ')}>
        {rows.filter(d => d.value > 0).map((d, i) => (
          <div key={d.label} className="h-full first:rounded-l-full last:rounded-r-full" title={`${d.label} · ${format(d.value)}`}
            style={{ width: `${share(d.value)}%`, background: FILLS[i % FILLS.length] }} />
        ))}
      </div>
      <ul className={cn('mt-5 grid gap-x-8', columns === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
        {rows.map((d, i) => (
          <li key={d.label} className="flex items-center gap-3 py-2.5 border-b border-gray-100 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: STROKES[i % STROKES.length] }} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-gray-800 leading-snug break-words">{d.label}</span>
              <span className="block text-[11px] text-gray-500 tabular-nums">
                {format(d.value)}{d.count !== undefined && countLabel ? ` · ${countLabel(d.count)}` : ''}
              </span>
            </span>
            <span className="text-base font-bold text-gray-900 tabular-nums">{total > 0 ? `${Math.round(share(d.value))}%` : '—'}</span>
          </li>
        ))}
      </ul>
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

// ─── Funding progress ───────────────────────────────────────────────────────

/**
 * How much of what was committed has been funded, with refunds carved out of the
 * funded part. One bar instead of several that usually read the same.
 */
export function FundingProgress({ committed, funded, refunded, format, labels }: {
  committed: number; funded: number; refunded: number; format: (n: number) => string;
  labels: { committed: string; funded: string; refunds: string; pctFunded: (pct: string) => string; noCommitment: string; noRefunds: string };
}) {
  const base = Math.max(committed, funded);
  const kept = Math.max(0, funded - refunded);
  const pct = (n: number) => (base > 0 ? (n / base) * 100 : 0);
  const stats = [
    { label: labels.committed, value: committed, dot: STROKES[3] },
    { label: labels.funded, value: funded, dot: STROKES[0] },
    { label: labels.refunds, value: refunded, dot: STROKES[5] },
  ];
  return (
    <div>
      <div className="grid grid-cols-3 gap-x-4">
        {stats.map(st => (
          <div key={st.label} className="min-w-0 flex flex-col">
            <p className="flex items-start gap-1.5 text-[11px] leading-tight text-gray-500">
              <span className="w-2 h-2 mt-[3px] rounded-full flex-shrink-0" style={{ background: st.dot }} />{st.label}
            </p>
            <p className={cn('mt-auto pt-1 text-lg font-bold tabular-nums tracking-tight', st.value ? 'text-gray-900' : 'text-gray-300')}>{format(st.value)}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 h-3 rounded-full overflow-hidden flex" style={{ background: FILLS[3] }}>
        <div className="h-full" style={{ width: `${pct(kept)}%`, background: FILLS[0] }} />
        {refunded > 0 && <div className="h-full" style={{ width: `${pct(refunded)}%`, background: FILLS[5] }} />}
      </div>
      <p className="mt-2 text-xs text-gray-600">
        {committed > 0 ? labels.pctFunded(`${Math.round((funded / committed) * 100)}%`) : labels.noCommitment}
        {refunded === 0 && <span className="text-gray-400"> · {labels.noRefunds}</span>}
      </p>
    </div>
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
