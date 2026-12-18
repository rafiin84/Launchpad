import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, BellRing, ChevronDown, FlaskConical, Flame, Plus, RefreshCw, Search } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useLiveRefresh } from '../../lib/useLiveRefresh';
import { CTA_SECONDARY } from '../ui/cta';
import { isPermissionError } from '../../services/crmInvestments';
import { fetchCompanyMentions, fetchRadarAccess, logMention, notifyAlerts, type MentionInput } from '../../services/crmSocialRadar';
import {
  DAY, PLATFORMS, SENTIMENTS, alerts as findAlerts, applyFilters, change, counts, direction, discussions, engagement,
  inWindow, isDummy, reputation, sentimentScore, trendSeries, type Mention, type Sentiment,
} from '../../lib/socialRadar';
import MentionCard from './MentionCard';
import RadarTrendChart from './RadarTrendChart';
import LogMentionModal from './LogMentionModal';
import { PlatformMark } from './radarUi';
import { SENTIMENT_TONE, ago, compact, platformLabel, scoreText, scoreTone, type RadarText } from './radarFormat';
import { Card, DirectionChip, ReputationCard, ScoreTile, SentimentBar, Tile } from './RadarWidgets';

const PERIODS = [7, 30, 90] as const;
const FEED_PAGE = 12;

/**
 * The Social Media Radar tab on a company's detail page: what people say about
 * THIS company — figures, alerts, sentiment trend, reputation, trending
 * discussions and the original posts. The company is the page's own
 * Portfolios record (`companyId`), matched against each mention's `Company`
 * lookup, so every company page shows only its own mentions. Sample mentions
 * are labelled "Dummy Data – For Testing Only" wherever they appear.
 */
export default function CompanySocialRadar({ companyId, companyName, userName, t, locale }: {
  companyId: string; companyName: string; userName: string; t: RadarText; locale: string;
}) {
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [days, setDays] = useState<number>(30);
  const [platform, setPlatform] = useState('');
  const [sentiment, setSentiment] = useState<Sentiment | ''>('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'newest' | 'engaged'>('newest');
  const [limit, setLimit] = useState(FEED_PAGE);
  const [logOpen, setLogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');
  const [canCreate, setCanCreate] = useState<boolean | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(''); }
    try {
      setMentions(await fetchCompanyMentions(companyId));
      setNow(Date.now());
      if (silent) setError('');
    } catch (err) {
      if (!silent) setError(isPermissionError(err) ? t.moduleMissing : err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally { if (!silent) setLoading(false); }
  }, [companyId, t.loadFailed, t.moduleMissing]);
  // A different company (navigating between company pages) starts clean.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { setLimit(FEED_PAGE); setNotice(''); void load(); }, [load]);
  useLiveRefresh(() => { if (!logOpen) void load(true); }, 5 * 60_000);
  useEffect(() => { void fetchRadarAccess().then(a => setCanCreate(a.canCreate)).catch(() => undefined); }, []);

  const from = now - days * DAY;
  const scoped = useMemo(() => applyFilters(mentions, { companyId: '', platform, sentiment: '', query }), [mentions, platform, query]);
  const cur = useMemo(() => inWindow(scoped, from, now), [scoped, from, now]);
  const prev = useMemo(() => inWindow(scoped, from - days * DAY, from), [scoped, from, days]);
  const c = counts(cur), p = counts(prev);
  const score = sentimentScore(cur), prevScore = sentimentScore(prev);
  const trend = useMemo(() => trendSeries(scoped, from, now), [scoped, from, now]);
  const rep = useMemo(() => reputation(scoped, now, days), [scoped, now, days]);
  const topics = useMemo(() => discussions(cur, now).slice(0, 6), [cur, now]);
  const companyAlerts = useMemo(() => findAlerts(mentions, now), [mentions, now]);
  const feed = useMemo(() => {
    const list = cur.filter(m => !sentiment || m.sentiment === sentiment);
    return sort === 'engaged' ? [...list].sort((a, b) => engagement(b) - engagement(a)) : list;
  }, [cur, sentiment, sort]);
  const dummyShown = cur.filter(isDummy).length;
  const anyDummy = mentions.some(isDummy);

  // Tell the investor team about this company's alerts (once per company per week).
  useEffect(() => { if (!loading && companyAlerts.length) void notifyAlerts(companyAlerts, userName); }, [loading, companyAlerts, userName]);

  async function save(i: MentionInput) {
    setSaving(true); setSaveError('');
    try { await logMention(i); setLogOpen(false); setNotice(t.saved); await load(true); }
    catch (err) { setSaveError(isPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.saveFailed); }
    finally { setSaving(false); }
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
        <div className="h-44 bg-white rounded-3xl ring-1 ring-gray-100 animate-pulse" />
        <div className="grid lg:grid-cols-3 gap-4"><div className="lg:col-span-2 h-72 bg-white rounded-3xl ring-1 ring-gray-100 animate-pulse" /><div className="h-72 bg-white rounded-3xl ring-1 ring-gray-100 animate-pulse" /></div>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-8 text-center">
        <AlertCircle size={22} className="text-red-300 mx-auto mb-2" />
        <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
        <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
        <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
      </div>
    );
  }

  const selectCls = 'h-8 appearance-none rounded-full ring-1 ring-gray-300 hover:ring-gray-400 bg-white pl-4 pr-9 text-xs outline-none';

  return (
    <div className="space-y-4">
      {/* Header card: filters + figures for this company */}
      <section className="bg-white rounded-3xl p-4 sm:p-5 ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0">
            <h2 className="text-sm font-bold text-gray-900">{t.title}</h2>
            <p className="text-[11px] text-gray-400 mt-0.5">{t.tabSubtitle.replace('{company}', companyName)}</p>
          </div>
          {canCreate !== false && (
            <button type="button" onClick={() => { setSaveError(''); setNotice(''); setLogOpen(true); }} className={CTA_SECONDARY}><Plus size={14} /> {t.logMention}</button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <div className="inline-flex p-1 bg-gray-100/80 rounded-full" role="tablist" aria-label={t.period}>
            {PERIODS.map(d => (
              <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => { setDays(d); setLimit(FEED_PAGE); }}
                className={cn('px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all', days === d ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
                {t.periods[String(d)]}
              </button>
            ))}
          </div>
          <label className="relative">
            <span className="sr-only">{t.allPlatforms}</span>
            <select value={platform} onChange={e => setPlatform(e.target.value)} className={selectCls}>
              <option value="">{t.allPlatforms}</option>
              {PLATFORMS.map(pl => <option key={pl} value={pl}>{platformLabel(pl)}</option>)}
            </select>
            <ChevronDown size={13} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" />
          </label>
          <label className="relative flex-1 min-w-[12rem]">
            <span className="sr-only">{t.search}</span>
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.search}
              className="w-full h-8 rounded-full ring-1 ring-gray-200 focus:ring-gray-400 bg-white pl-8 pr-3 text-xs outline-none" />
          </label>
          <button type="button" onClick={() => void load()} title={t.refresh} className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-700">
            <RefreshCw size={12} /> {ago(new Date(now).toISOString(), locale)}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 mt-4">
          <Tile i={0} label={t.tileTotal} value={compact(c.total, locale)} ch={change(c.total, p.total)} days={days} t={t} />
          <Tile i={2} label={t.tilePositive} value={compact(c.positive, locale)} ch={change(c.positive, p.positive)} days={days} t={t} share={c.total ? c.positive / c.total : null} />
          <Tile i={4} label={t.tileNegative} value={compact(c.negative, locale)} ch={change(c.negative, p.negative)} days={days} t={t} share={c.total ? c.negative / c.total : null} invert />
          <Tile i={1} label={t.tileNeutral} value={compact(c.neutral, locale)} ch={change(c.neutral, p.neutral)} days={days} t={t} share={c.total ? c.neutral / c.total : null} neutral />
          <ScoreTile score={score} prev={prevScore} t={t} days={days} />
          <Tile i={5} label={t.tileEngagement} value={compact(c.engagement, locale)} ch={change(c.engagement, p.engagement)} days={days} t={t} />
        </div>
      </section>

      {anyDummy && (
        <div role="note" className="flex items-start gap-3 rounded-2xl bg-amber-50 ring-1 ring-amber-200 px-4 py-3">
          <FlaskConical size={18} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-amber-900">{t.dummyBannerTitle}</p>
            <p className="text-amber-800 text-xs mt-0.5">{t.dummyBanner.replace('{n}', String(dummyShown))} {t.liveNotConnected}</p>
          </div>
        </div>
      )}
      {notice && <div role="status" className="text-sm rounded-2xl px-4 py-2.5 bg-emerald-50 text-emerald-700 border border-emerald-100">{notice}</div>}

      {mentions.length === 0 ? (
        <section className="bg-white rounded-3xl p-10 text-center ring-1 ring-gray-100">
          <p className="text-sm font-semibold text-gray-800">{t.emptyTitle}</p>
          <p className="text-xs text-gray-400 mt-1">{t.emptyBodyCompany.replace('{company}', companyName)}</p>
        </section>
      ) : (
        <>
          {/* Alerts for this company */}
          <section aria-label={t.alertsTitle} className="space-y-2">
            {companyAlerts.length === 0 ? (
              <p className="text-xs text-gray-500 bg-white rounded-2xl ring-1 ring-gray-100 px-4 py-2.5 flex items-center gap-2"><BellRing size={13} className="text-gray-300" />{t.alertsNoneCompany}</p>
            ) : companyAlerts.map(a => (
              <div key={a.key} role="alert" className="rounded-2xl bg-gradient-to-r from-rose-50 to-white ring-1 ring-rose-100 px-4 py-3 flex items-start gap-3">
                <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-500 flex items-center justify-center shrink-0">{a.kind === 'negativeSpike' ? <AlertTriangle size={17} /> : <Flame size={17} />}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900 flex flex-wrap items-center gap-2">
                    {(a.kind === 'negativeSpike' ? t.alertSpike : t.alertViral).replace('{company}', companyName)}
                    {a.dummy && <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">{t.dummyBadge}</span>}
                  </p>
                  <p className="text-xs text-gray-600 mt-0.5">
                    {a.kind === 'negativeSpike'
                      ? t.alertSpikeBody.replace('{now}', String(a.current)).replace('{before}', String(a.previous)).replace('{topic}', a.topic ? t.alertSpikeTopic.replace('{topic}', a.topic) : '')
                      : t.alertViralBody.replace('{platform}', platformLabel(a.mention?.platform ?? '')).replace('{n}', compact(a.current, locale)).replace('{text}', (a.mention?.text ?? '').slice(0, 110))}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-1">{t.alertNotified}</p>
                </div>
              </div>
            ))}
          </section>

          {/* Trend + reputation */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="lg:col-span-2" title={t.trendTitle} note={t.trendNote.replace('{bucket}', days <= 31 ? t.day : t.week)}
              action={<div className="flex flex-wrap gap-1.5 justify-end">
                <DirectionChip dir={direction(cur, from, now, 'Negative')} kind="neg" t={t} />
                <DirectionChip dir={direction(cur, from, now, 'Positive')} kind="pos" t={t} />
              </div>}>
              <RadarTrendChart points={trend} t={t} locale={locale} daily={days <= 31} />
              <div className="flex flex-wrap items-center gap-4 mt-2 text-[11px] text-gray-500">
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: SENTIMENT_TONE.Positive.stroke }} />{t.sentiment.Positive}</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: SENTIMENT_TONE.Negative.stroke }} />{t.sentiment.Negative}</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 rounded bg-violet-400" />{t.tileScore}</span>
              </div>
            </Card>
            <ReputationCard rep={rep} t={t} subtitle={t.periods[String(days)]} />
          </div>

          {/* Trending discussions */}
          <Card title={t.trendingTitle} note={t.trendingNote}>
            {topics.length === 0 ? <p className="text-xs text-gray-400 py-6 text-center">{t.noMentions}</p> : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {topics.map(d => (
                  <li key={d.topic} className="rounded-2xl ring-1 ring-gray-100 p-3.5 hover:ring-gray-200">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-900 truncate">#{d.topic}</p>
                      {d.recent > d.earlier && <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-orange-600 bg-orange-50 rounded-full px-1.5 py-0.5 shrink-0"><Flame size={10} />{t.thisWeek.replace('{n}', String(d.recent - d.earlier))}</span>}
                    </div>
                    <SentimentBar pos={d.positive} neu={d.neutral} neg={d.negative} />
                    <div className="mt-2 flex items-center justify-between text-[11px] text-gray-500">
                      <span>{t.mentionsCount.replace('{n}', String(d.count))} · {compact(d.engagement, locale)} {t.tileEngagement.toLowerCase()}</span>
                      <span className={cn('font-semibold', scoreTone(d.score))}>{scoreText(d.score)}</span>
                    </div>
                    <p className="mt-2 text-xs text-gray-600 line-clamp-2">“{d.topMention.text}”</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Mentions feed */}
          <Card title={t.feedTitle} note={`${feed.length} · ${t.periods[String(days)]}`}
            action={<div className="flex flex-wrap items-center gap-2 justify-end">
              <div className="inline-flex p-1 bg-gray-100/80 rounded-full" role="tablist">
                {(['', ...SENTIMENTS] as const).map(s => (
                  <button key={s || 'all'} type="button" role="tab" aria-selected={sentiment === s} onClick={() => { setSentiment(s); setLimit(FEED_PAGE); }}
                    className={cn('px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap', sentiment === s ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}>
                    {s ? t.sentiment[s] : t.allSentiments}
                  </button>
                ))}
              </div>
              <select value={sort} onChange={e => setSort(e.target.value as 'newest' | 'engaged')} aria-label={t.sortNewest}
                className="h-8 rounded-full ring-1 ring-gray-200 bg-white px-3 text-xs outline-none">
                <option value="newest">{t.sortNewest}</option>
                <option value="engaged">{t.sortEngaged}</option>
              </select>
            </div>}>
            {feed.length === 0 ? <p className="text-sm text-gray-400 text-center py-10">{t.noMentions}</p> : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {feed.slice(0, limit).map(m => <MentionCard key={m.id} m={m} t={t} locale={locale} showCompany={false} />)}
                </div>
                {feed.length > limit && (
                  <div className="text-center mt-4"><button type="button" onClick={() => setLimit(l => l + FEED_PAGE)} className={CTA_SECONDARY}>{t.showMore} ({feed.length - limit})</button></div>
                )}
              </>
            )}
          </Card>
        </>
      )}

      {/* Data sources */}
      <Card title={t.sourcesTitle} note={t.sourcesNote}>
        <ul className="flex flex-wrap gap-2">
          {(['X', 'LinkedIn', 'Reddit', 'Facebook', 'News'] as const).map(pl => (
            <li key={pl} className="inline-flex items-center gap-2 rounded-full ring-1 ring-gray-200 pl-1 pr-3 py-1">
              <PlatformMark platform={pl} size="sm" />
              <span className="text-xs font-medium text-gray-700">{platformLabel(pl)}</span>
              <span className="text-[10px] text-gray-400">{t.notConnected}</span>
            </li>
          ))}
        </ul>
      </Card>

      {logOpen && (
        <LogMentionModal companies={[{ id: companyId, name: companyName }]} defaultCompanyId={companyId} t={t} saving={saving} error={saveError}
          onSave={i => void save(i)} onClose={() => { if (!saving) setLogOpen(false); }} />
      )}
    </div>
  );
}
