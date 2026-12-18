import { ArrowDownRight, ArrowUpRight, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '../../lib/cn';
import { tileTone } from '../ui/tones';
import type { change, reputation } from '../../lib/socialRadar';
import { PlatformMark } from './radarUi';
import { SENTIMENT_TONE, platformLabel, scoreText, scoreTone, type RadarText } from './radarFormat';

/** Building blocks of the Social Media Radar tab (cards, figure tiles, sentiment bars, reputation). */
export function Card({ title, note, action, className, children }: { title: string; note?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn('bg-white rounded-3xl p-5 ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)] min-w-0', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-gray-900">{title}</h2>
          {note && <p className="text-[11px] text-gray-400 mt-0.5 max-w-2xl">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Tile({ i, label, value, ch, days, t, share, invert, neutral }: {
  i: number; label: string; value: string; ch: ReturnType<typeof change>; days: number; t: RadarText; share?: number | null; invert?: boolean; neutral?: boolean;
}) {
  const up = ch.pct !== null && ch.pct > 0, down = ch.pct !== null && ch.pct < 0;
  const good = neutral ? null : invert ? down : up;
  return (
    <div className={cn('rounded-2xl p-3.5', tileTone(i))}>
      <p className="text-[11px] font-medium text-gray-500">{label}</p>
      <p className="text-2xl font-bold text-gray-900 tabular-nums mt-1">{value}</p>
      <p className="text-[10px] text-gray-500 mt-1 flex items-center gap-1 flex-wrap">
        {ch.pct === null ? <span>{t.noChange}</span> : (
          <span className={cn('inline-flex items-center font-semibold', good === null ? 'text-gray-600' : good ? 'text-emerald-600' : (up || down) ? 'text-rose-600' : 'text-gray-600')}>
            {up ? <ArrowUpRight size={11} /> : down ? <ArrowDownRight size={11} /> : <Minus size={11} />}{ch.pct > 0 ? '+' : ''}{ch.pct}%
          </span>
        )}
        <span className="text-gray-400">{t.vsPrevious.replace('{n}', String(days))}</span>
      </p>
      {share !== undefined && share !== null && <p className="text-[10px] text-gray-400 mt-0.5">{Math.round(share * 100)}%</p>}
    </div>
  );
}

/** −100…+100 as a half gauge. */
export function ScoreTile({ score, prev, t, days }: { score: number | null; prev: number | null; t: RadarText; days: number }) {
  const v = score ?? 0;
  const angle = ((v + 100) / 200) * 180;
  const r = 34, cx = 40, cy = 40;
  const pt = (a: number) => [cx - r * Math.cos((a * Math.PI) / 180), cy - r * Math.sin((a * Math.PI) / 180)];
  const [x, y] = pt(angle);
  const color = score === null ? '#e5e7eb' : score >= 20 ? '#34d399' : score <= -20 ? '#fb7185' : '#fbbf24';
  const delta = score !== null && prev !== null ? score - prev : null;
  return (
    <div className={cn('rounded-2xl p-3.5', tileTone(3))} title={t.scoreHint}>
      <p className="text-[11px] font-medium text-gray-500">{t.tileScore}</p>
      <div className="flex items-end gap-2">
        <svg viewBox="0 0 80 44" className="w-16 h-9 shrink-0" aria-hidden>
          <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke="#f1f5f9" strokeWidth="7" strokeLinecap="round" />
          {score !== null && <path d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x} ${y}`} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" />}
        </svg>
        <p className={cn('text-2xl font-bold tabular-nums', scoreTone(score))}>{scoreText(score)}</p>
      </div>
      <p className="text-[10px] text-gray-500 mt-1">
        {delta === null ? t.noChange : <><span className={cn('font-semibold', delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-rose-600' : 'text-gray-600')}>{delta > 0 ? '+' : ''}{delta} pts</span> <span className="text-gray-400">{t.vsPrevious.replace('{n}', String(days))}</span></>}
      </p>
    </div>
  );
}

export function SentimentBar({ pos, neu, neg }: { pos: number; neu: number; neg: number }) {
  const total = pos + neu + neg || 1;
  return (
    <div className="mt-2 flex h-1.5 rounded-full overflow-hidden bg-gray-100" aria-hidden>
      <span style={{ width: `${(pos / total) * 100}%`, background: SENTIMENT_TONE.Positive.stroke }} />
      <span style={{ width: `${(neu / total) * 100}%`, background: SENTIMENT_TONE.Neutral.fill }} />
      <span style={{ width: `${(neg / total) * 100}%`, background: SENTIMENT_TONE.Negative.stroke }} />
    </div>
  );
}

export function DirectionChip({ dir, kind, t }: { dir: 'up' | 'down' | 'flat'; kind: 'pos' | 'neg'; t: RadarText }) {
  const text = kind === 'neg' ? (dir === 'up' ? t.negRising : dir === 'down' ? t.negFalling : t.negFlat) : (dir === 'up' ? t.posRising : dir === 'down' ? t.posFalling : t.posFlat);
  const bad = (kind === 'neg' && dir === 'up') || (kind === 'pos' && dir === 'down');
  const good = (kind === 'neg' && dir === 'down') || (kind === 'pos' && dir === 'up');
  const Icon = dir === 'up' ? TrendingUp : dir === 'down' ? TrendingDown : Minus;
  return <span className={cn('inline-flex items-center gap-1 text-[11px] font-medium rounded-full px-2 py-0.5', bad ? 'bg-rose-50 text-rose-600' : good ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500')}><Icon size={11} />{text}</span>;
}

export function ReputationCard({ rep, t, subtitle }: { rep: ReturnType<typeof reputation>; t: RadarText; subtitle: string }) {
  const trendText = { improving: t.improving, declining: t.declining, steady: t.steady, unknown: t.unknown }[rep.trend];
  const trendTone = rep.trend === 'improving' ? 'bg-emerald-50 text-emerald-700' : rep.trend === 'declining' ? 'bg-rose-50 text-rose-600' : 'bg-gray-100 text-gray-500';
  const max = Math.max(1, ...rep.platforms.map(p => p.count));
  return (
    <Card title={t.reputationTitle} note={subtitle}>
      <div className="flex items-center gap-4">
        <div className={cn('w-20 h-20 rounded-full flex flex-col items-center justify-center ring-8 shrink-0',
          rep.score === null ? 'ring-gray-100' : rep.score >= 20 ? 'ring-emerald-100' : rep.score <= -20 ? 'ring-rose-100' : 'ring-amber-100')}>
          <span className={cn('text-2xl font-bold tabular-nums', scoreTone(rep.score))}>{scoreText(rep.score)}</span>
        </div>
        <div className="min-w-0">
          <span className={cn('inline-flex items-center text-xs font-semibold rounded-full px-2.5 py-1', trendTone)}>{trendText}</span>
          <p className="text-[11px] text-gray-400 mt-1.5">{t.previousScore.replace('{score}', scoreText(rep.previous))}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 mt-5">
        <TopicList title={t.praised} items={rep.praised} tone="text-emerald-700 bg-emerald-50" empty={t.nothingYet} />
        <TopicList title={t.criticised} items={rep.criticised} tone="text-rose-600 bg-rose-50" empty={t.nothingYet} />
      </div>
      {rep.platforms.length > 0 && (
        <div className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-2">{t.byPlatform}</p>
          <ul className="space-y-1.5">
            {rep.platforms.map(p => (
              <li key={p.platform} className="flex items-center gap-2 text-xs">
                <PlatformMark platform={p.platform} size="sm" />
                <span className="w-16 truncate text-gray-600">{platformLabel(p.platform)}</span>
                <span className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden"><span className="block h-full rounded-full bg-violet-300" style={{ width: `${(p.count / max) * 100}%` }} /></span>
                <span className="w-6 text-right tabular-nums text-gray-500">{p.count}</span>
                <span className={cn('w-9 text-right tabular-nums font-semibold', scoreTone(p.score))}>{scoreText(p.score)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

export function TopicList({ title, items, tone, empty }: { title: string; items: Array<{ topic: string; count: number }>; tone: string; empty: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">{title}</p>
      {items.length === 0 ? <p className="text-xs text-gray-300">{empty}</p> : (
        <ul className="flex flex-wrap gap-1">
          {items.map(i => <li key={i.topic} className={cn('text-[11px] font-medium rounded-full px-2 py-0.5', tone)}>{i.topic} · {i.count}</li>)}
        </ul>
      )}
    </div>
  );
}
