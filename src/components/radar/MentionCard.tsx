import { ExternalLink, Eye, Heart, MessageCircle, Repeat2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { isDummy, type Mention } from '../../lib/socialRadar';
import { OriginBadge, PlatformMark, SentimentPill } from './radarUi';
import { ago, compact, platformLabel, type RadarText } from './radarFormat';

/** One public mention: who, where, when, what was said, how it landed, and the link to the original. */
export default function MentionCard({ m, t, locale, showCompany }: { m: Mention; t: RadarText; locale: string; showCompany: boolean }) {
  const dummy = isDummy(m);
  return (
    <article className={cn('rounded-2xl bg-white ring-1 p-4 transition-shadow hover:shadow-md',
      m.sentiment === 'Negative' ? 'ring-rose-100' : m.sentiment === 'Positive' ? 'ring-emerald-100' : 'ring-gray-100')}>
      <header className="flex items-start gap-3">
        <PlatformMark platform={m.platform} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-semibold text-gray-900 truncate">{m.authorName || platformLabel(m.platform)}</p>
            {m.authorHandle && m.authorHandle !== m.authorName && <p className="text-xs text-gray-400 truncate">{m.authorHandle}</p>}
          </div>
          <p className="text-[11px] text-gray-400 mt-0.5">
            {platformLabel(m.platform)} · <time dateTime={m.postedAt} title={new Date(m.postedAt).toLocaleString(locale)}>{ago(m.postedAt, locale)}</time>
            {showCompany && m.companyName && <> · <span className="text-gray-600 font-medium">{m.companyName}</span></>}
          </p>
        </div>
        <SentimentPill sentiment={m.sentiment} t={t} />
      </header>

      <p className="mt-3 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap break-words">{m.text}</p>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <OriginBadge origin={m.origin} t={t} />
        {m.topic && <span className="text-[11px] font-medium text-violet-700 bg-violet-50 rounded-full px-2 py-0.5">#{m.topic}</span>}
        {m.score !== null && <span className="text-[11px] text-gray-400">{t.score.replace('{n}', m.score.toFixed(2))}</span>}
      </div>

      <footer className="mt-3 pt-3 border-t border-gray-50 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500">
        <span className="inline-flex items-center gap-1" title={t.likes}><Heart size={13} className="text-rose-300" />{compact(m.likes, locale)}</span>
        <span className="inline-flex items-center gap-1" title={t.comments}><MessageCircle size={13} className="text-sky-300" />{compact(m.comments, locale)}</span>
        <span className="inline-flex items-center gap-1" title={t.shares}><Repeat2 size={13} className="text-emerald-300" />{compact(m.shares, locale)}</span>
        {m.reach > 0 && <span className="inline-flex items-center gap-1" title={t.reach}><Eye size={13} className="text-gray-300" />{compact(m.reach, locale)}</span>}
        {m.url && (
          <a href={m.url} target="_blank" rel="noopener noreferrer" title={dummy ? t.sampleLink : undefined}
            className="ml-auto inline-flex items-center gap-1 font-medium text-gray-700 hover:text-gray-900">
            {dummy ? t.sampleLink : t.viewSource}<ExternalLink size={12} />
          </a>
        )}
      </footer>
    </article>
  );
}
