import { FlaskConical, Newspaper, PencilLine, Radio, Star } from 'lucide-react';
import { cn } from '../../lib/cn';
import { ORIGIN, type Sentiment } from '../../lib/socialRadar';
import { PLATFORM_STYLE, SENTIMENT_TONE, type RadarText } from './radarFormat';



export function PlatformMark({ platform, size = 'md' }: { platform: string; size?: 'sm' | 'md' }) {
  const s = PLATFORM_STYLE[platform];
  const box = size === 'sm' ? 'w-5 h-5 text-[9px] rounded-md' : 'w-9 h-9 text-xs rounded-xl';
  if (!s) {
    const Icon = platform === 'News' ? Newspaper : platform === 'Review Site' ? Star : Radio;
    return <span aria-hidden className={cn('inline-flex items-center justify-center bg-slate-100 text-slate-600 shrink-0', box)}><Icon size={size === 'sm' ? 11 : 16} /></span>;
  }
  return <span aria-hidden className={cn('inline-flex items-center justify-center font-black shrink-0', s.tone, box)}>{s.mark}</span>;
}


export function SentimentPill({ sentiment, t }: { sentiment: Sentiment; t: RadarText }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2 py-0.5 ring-1', SENTIMENT_TONE[sentiment].pill)}>
      <span className={cn('w-1.5 h-1.5 rounded-full', SENTIMENT_TONE[sentiment].dot)} />{t.sentiment[sentiment]}
    </span>
  );
}

/** Where a mention came from. Dummy data is always labelled, in words, never just a colour. */
export function OriginBadge({ origin, t }: { origin: string; t: RadarText }) {
  if (origin === ORIGIN.dummy) {
    return <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-800 bg-amber-100 ring-1 ring-amber-200 rounded-full px-2 py-0.5"><FlaskConical size={10} />{t.dummyBadge}</span>;
  }
  if (origin === ORIGIN.manual) {
    return <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 bg-indigo-50 ring-1 ring-indigo-100 rounded-full px-2 py-0.5"><PencilLine size={10} />{t.manualBadge}</span>;
  }
  if (origin === ORIGIN.live) return <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-100 rounded-full px-2 py-0.5"><Radio size={10} />{t.liveBadge}</span>;
  return null;
}

