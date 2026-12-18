import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { TrendPoint } from '../../lib/socialRadar';
import { AXIS, GRID } from '../reports/reportTheme';
import { SENTIMENT_TONE, type RadarText } from './radarFormat';

/**
 * Positive mentions rise above the line, negative ones drop below it (a
 * diverging bar per day or week), with the sentiment score on the right axis.
 * Neutral counts are in the tooltip.
 */
export default function RadarTrendChart({ points, t, locale, daily }: { points: TrendPoint[]; t: RadarText; locale: string; daily: boolean }) {
  const data = points.map(p => ({
    name: new Date(p.start).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
    positive: p.positive, negative: -p.negative, neutral: p.neutral, score: p.score,
  }));
  const max = Math.max(1, ...points.map(p => Math.max(p.positive, p.negative)));
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} stackOffset="sign">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="name" tick={{ fontSize: 10, fill: AXIS }} tickLine={false} axisLine={false} interval={daily ? 'preserveStartEnd' : 0} minTickGap={12} />
          <YAxis yAxisId="n" domain={[-max, max]} allowDecimals={false} tick={{ fontSize: 10, fill: AXIS }} tickLine={false} axisLine={false}
            tickFormatter={(v: number) => String(Math.abs(v))} />
          <YAxis yAxisId="s" orientation="right" domain={[-100, 100]} hide />
          <ReferenceLine yAxisId="n" y={0} stroke="#e2e8f0" />
          <Tooltip cursor={{ fill: 'rgba(148,163,184,0.08)' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as { positive: number; negative: number; neutral: number; score: number | null };
              return (
                <div className="rounded-xl bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-gray-100">
                  <p className="font-semibold text-gray-900 mb-1">{label}</p>
                  <p className="text-emerald-600">{t.sentiment.Positive}: {d.positive}</p>
                  <p className="text-rose-500">{t.sentiment.Negative}: {Math.abs(d.negative)}</p>
                  <p className="text-slate-500">{t.sentiment.Neutral}: {d.neutral}</p>
                  <p className="text-violet-600 mt-1">{t.tileScore}: {d.score === null ? '—' : d.score}</p>
                </div>
              );
            }} />
          <Bar yAxisId="n" dataKey="positive" stackId="s" fill={SENTIMENT_TONE.Positive.stroke} radius={[3, 3, 0, 0]} maxBarSize={daily ? 12 : 26} isAnimationActive={false} />
          <Bar yAxisId="n" dataKey="negative" stackId="s" fill={SENTIMENT_TONE.Negative.stroke} radius={[3, 3, 0, 0]} maxBarSize={daily ? 12 : 26} isAnimationActive={false} />
          <Line yAxisId="s" type="monotone" dataKey="score" stroke="#a78bfa" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
