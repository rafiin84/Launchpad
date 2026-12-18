import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, BellRing, ChevronDown, FlaskConical, Flame, Minus, Plus,
  RefreshCw, Search, TrendingDown, TrendingUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { cn } from '../lib/cn';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import { HeaderActions } from '../components/layout/DesktopHeader';
import { CTA_SECONDARY } from '../components/ui/cta';
import { TABLE_HEAD, tileTone } from '../components/ui/tones';
import { fetchCRMPortfolio } from '../services/crmPortfolio';
import { isPermissionError } from '../services/crmInvestments';
import { fetchMentions, fetchRadarAccess, logMention, notifyAlerts, type MentionInput } from '../services/crmSocialRadar';
import {
  DAY, PLATFORMS, SENTIMENTS, alerts as findAlerts, applyFilters, change, companyActivity, counts, direction, discussions, engagement,
  inWindow, isDummy, reputation, sentimentScore, trendSeries, type Mention, type Sentiment,
} from '../lib/socialRadar';
import MentionCard from '../components/radar/MentionCard';
import RadarTrendChart from '../components/radar/RadarTrendChart';
import LogMentionModal from '../components/radar/LogMentionModal';
import { PlatformMark } from '../components/radar/radarUi';
import { SENTIMENT_TONE, ago, compact, platformLabel, scoreText, scoreTone, type RadarText } from '../components/radar/radarFormat';

const PERIODS = [7, 30, 90] as const;
const FEED_PAGE = 12;

/**
 * Social Media Radar (investor portal only): what people say about portfolio
 * companies — sentiment, trends, trending discussions, company-wise activity,
 * negative-spike alerts and the original posts. Every figure is worked out from
 * the mentions in the Social_Media_Radar module (lib/socialRadar.ts); sample
 * mentions are labelled "Dummy Data – For Testing Only" wherever they appear.
 */
function SocialRadarPage() {
  const { t: all, language } = useLanguage();
  const t = all.radar;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser } = useAuth();
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();
  useEffect(() => { setPageTitle(t.title); return () => setPageTitle(null); }, [t.title, setPageTitle]);

  const [params, setParams] = useSearchParams();
  const companyId = params.get('company') ?? '';
  const setCompany = (id: string) => { const p = new URLSearchParams(params); if (id) p.set('company', id); else p.delete('company'); setParams(p, { replace: true }); };

  const [mentions, setMentions] = useState<Mention[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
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
      const [ms, cos] = await Promise.all([fetchMentions(), fetchCRMPortfolio().catch(() => [])]);
      setMentions(ms);
      setCompanies(cos.map(c => ({ id: c.id, name: c.companyName })).filter(c => c.name));
      setNow(Date.now());
      if (silent) setError('');
    } catch (err) {
      if (!silent) setError(isPermissionError(err) ? t.moduleMissing : err instanceof Error && err.message ? err.message : t.loadFailed);
    } finally { if (!silent) setLoading(false); }
  }, [t.loadFailed, t.moduleMissing]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load from CRM
  useEffect(() => { void load(); }, [load]);
  useLiveRefresh(() => { if (!logOpen) void load(true); }, 5 * 60_000);
  useEffect(() => { void fetchRadarAccess().then(a => setCanCreate(a.canCreate)).catch(() => undefined); }, []);

  // Companies to choose from: every portfolio company, plus any a mention names that the list didn't return.
  const companyList = useMemo(() => {
    const m = new Map(companies.map(c => [c.id, c.name]));
    for (const x of mentions) if (x.companyId && !m.has(x.companyId)) m.set(x.companyId, x.companyName || '—');
    return [...m.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [companies, mentions]);
  const companyName = companyList.find(c => c.id === companyId)?.name ?? '';

  const from = now - days * DAY;
  const scoped = useMemo(() => applyFilters(mentions, { companyId, platform, sentiment: '', query }), [mentions, companyId, platform, query]);
  const cur = useMemo(() => inWindow(scoped, from, now), [scoped, from, now]);
  const prev = useMemo(() => inWindow(scoped, from - days * DAY, from), [scoped, from, days]);
  const c = counts(cur), p = counts(prev);
  const score = sentimentScore(cur), prevScore = sentimentScore(prev);
  const trend = useMemo(() => trendSeries(scoped, from, now), [scoped, from, now]);
  const rep = useMemo(() => reputation(scoped, now, days), [scoped, now, days]);
  const topics = useMemo(() => discussions(cur, now).slice(0, 6), [cur, now]);
  const activity = useMemo(() => companyActivity(applyFilters(mentions, { companyId: '', platform, sentiment: '', query }), companyList, now, days), [mentions, platform, query, companyList, now, days]);
  const allAlerts = useMemo(() => findAlerts(mentions, now), [mentions, now]);
  const shownAlerts = allAlerts.filter(a => !companyId || a.companyId === companyId);
  const feed = useMemo(() => {
    const list = cur.filter(m => !sentiment || m.sentiment === sentiment);
    return sort === 'engaged' ? [...list].sort((a, b) => engagement(b) - engagement(a)) : list;
  }, [cur, sentiment, sort]);
  const dummyShown = cur.filter(isDummy).length;
  const anyDummy = mentions.some(isDummy);

  // Notify the investor team of this week's alerts (once per company per week).
  useEffect(() => { if (!loading && allAlerts.length) void notifyAlerts(allAlerts, currentUser.name); }, [loading, allAlerts, currentUser.name]);

  async function save(i: MentionInput) {
    setSaving(true); setSaveError('');
    try { await logMention(i); setLogOpen(false); setNotice(t.saved); await load(true); }
    catch (err) { setSaveError(isPermissionError(err) ? t.noPermission : err instanceof Error && err.message ? err.message : t.saveFailed); }
    finally { setSaving(false); }
  }

  const selectCls = 'h-9 appearance-none rounded-full ring-1 ring-gray-300 hover:ring-gray-400 bg-white pl-4 pr-9 text-sm outline-none';

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {/* Heading row */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
          <p className="text-xs text-gray-500 mt-0.5">{t.subtitle}</p>
        </div>
        <label className="relative w-56 max-w-full">
          <span className="sr-only">{t.companyLabel}</span>
          <select value={companyId} onChange={e => { setCompany(e.target.value); setLimit(FEED_PAGE); }} className={cn(selectCls, 'w-full', companyId ? 'text-gray-900 font-medium' : 'text-gray-600')}>
            <option value="">{t.allCompanies}</option>
            {companyList.map(co => <option key={co.id} value={co.id}>{co.name}</option>)}
          </select>
          <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-600" />
        </label>
        {canCreate !== false && (
          <button type="button" onClick={() => { setSaveError(''); setNotice(''); setLogOpen(true); }} className={CTA_SECONDARY}><Plus size={14} /> {t.logMention}</button>
        )}
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      {loading ? (
        <div className="space-y-4" aria-busy="true" aria-label={t.loading}>
          <div className="h-48 bg-white rounded-3xl ring-1 ring-gray-100 animate-pulse" />
          <div className="grid lg:grid-cols-3 gap-4"><div className="lg:col-span-2 h-80 bg-white rounded-3xl ring-1 ring-gray-100 animate-pulse" /><div className="h-80 bg-white rounded-3xl ring-1 ring-gray-100 animate-pulse" /></div>
        </div>
      ) : error ? (
        <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-8 text-center">
          <AlertCircle size={22} className="text-red-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-600">{t.loadFailed}</p>
          <p className="text-xs text-red-400 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-500 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full"><RefreshCw size={12} /> {t.retry}</button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Header card: filters + figures */}
          <section className="bg-white rounded-3xl p-4 sm:p-5 ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]">
            <div className="flex flex-wrap items-center gap-2">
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
                <select value={platform} onChange={e => setPlatform(e.target.value)} className={cn(selectCls, 'h-8 text-xs')}>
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
              <button type="button" onClick={() => void load()} title={t.refresh} className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-700">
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
              <p className="text-xs text-gray-400 mt-1">{t.emptyBody}</p>
            </section>
          ) : (
            <>
              {/* Alerts */}
              <section aria-label={t.alertsTitle} className="space-y-2">
                {shownAlerts.length === 0 ? (
                  <p className="text-xs text-gray-500 bg-white rounded-2xl ring-1 ring-gray-100 px-4 py-2.5 flex items-center gap-2"><BellRing size={13} className="text-gray-300" />{t.alertsNone}</p>
                ) : shownAlerts.map(a => (
                  <div key={a.key} role="alert" className="rounded-2xl bg-gradient-to-r from-rose-50 to-white ring-1 ring-rose-100 px-4 py-3 flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-500 flex items-center justify-center shrink-0">{a.kind === 'negativeSpike' ? <AlertTriangle size={17} /> : <Flame size={17} />}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-gray-900 flex flex-wrap items-center gap-2">
                        {(a.kind === 'negativeSpike' ? t.alertSpike : t.alertViral).replace('{company}', a.companyName)}
                        {a.dummy && <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">{t.dummyBadge}</span>}
                      </p>
                      <p className="text-xs text-gray-600 mt-0.5">
                        {a.kind === 'negativeSpike'
                          ? t.alertSpikeBody.replace('{now}', String(a.current)).replace('{before}', String(a.previous)).replace('{topic}', a.topic ? t.alertSpikeTopic.replace('{topic}', a.topic) : '')
                          : t.alertViralBody.replace('{platform}', platformLabel(a.mention?.platform ?? '')).replace('{n}', compact(a.current, locale)).replace('{text}', (a.mention?.text ?? '').slice(0, 110))}
                      </p>
                      <p className="text-[10px] text-gray-400 mt-1">{t.alertNotified}</p>
                    </div>
                    {!companyId && <button type="button" onClick={() => setCompany(a.companyId)} className="text-xs font-semibold text-gray-700 hover:text-gray-900 inline-flex items-center gap-1 shrink-0">{t.open}<ArrowRight size={12} /></button>}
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
                <ReputationCard rep={rep} t={t} subtitle={companyName || t.reputationPortfolio} />
              </div>

              {/* Trending discussions + company-wise activity */}
              <div className={cn('grid grid-cols-1 gap-4', !companyId && 'xl:grid-cols-2')}>
                <Card title={t.trendingTitle} note={t.trendingNote}>
                  {topics.length === 0 ? <p className="text-xs text-gray-400 py-6 text-center">{t.noMentions}</p> : (
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {topics.map(d => (
                        <li key={`${d.companyId}-${d.topic}`} className="rounded-2xl ring-1 ring-gray-100 p-3.5 hover:ring-gray-200">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-gray-900 truncate">#{d.topic}</p>
                            {d.recent > d.earlier && <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-orange-600 bg-orange-50 rounded-full px-1.5 py-0.5 shrink-0"><Flame size={10} />{t.thisWeek.replace('{n}', String(d.recent - d.earlier))}</span>}
                          </div>
                          {!companyId && <p className="text-[11px] text-gray-400">{d.companyName}</p>}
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
                {!companyId && (
                  <Card title={t.companiesTitle} note={t.periods[String(days)]}>
                    <div className="overflow-x-auto -mx-1">
                      <table className="w-full text-sm min-w-[34rem]">
                        <thead><tr className={cn('text-left text-[10px] uppercase tracking-wide text-gray-500', TABLE_HEAD)}>
                          <th className="px-3 py-2 font-semibold rounded-l-xl">{t.colCompany}</th>
                          <th className="px-3 py-2 font-semibold text-right">{t.colMentions}</th>
                          <th className="px-3 py-2 font-semibold">{t.colSentiment}</th>
                          <th className="px-3 py-2 font-semibold text-right">{t.colScore}</th>
                          <th className="px-3 py-2 font-semibold text-right rounded-r-xl">{t.colNegTrend}</th>
                        </tr></thead>
                        <tbody>
                          {activity.slice(0, 10).map(r => (
                            <tr key={r.companyId} onClick={() => setCompany(r.companyId)} className="border-b border-gray-50 last:border-0 cursor-pointer hover:bg-gray-50/70">
                              <td className="px-3 py-2.5">
                                <p className="font-medium text-gray-900 truncate max-w-[12rem]">{r.companyName}</p>
                                <p className="text-[10px] text-gray-400">{r.lastMention ? `${t.colLast}: ${ago(r.lastMention, locale)}` : t.noMentionsYet}{r.dummy ? ` · ${t.dummyBadge}` : ''}</p>
                              </td>
                              <td className="px-3 py-2.5 text-right tabular-nums">{r.counts.total || '—'}</td>
                              <td className="px-3 py-2.5 w-40">{r.counts.total ? <SentimentBar pos={r.counts.positive} neu={r.counts.neutral} neg={r.counts.negative} /> : <span className="text-[11px] text-gray-300">—</span>}</td>
                              <td className={cn('px-3 py-2.5 text-right font-semibold tabular-nums', scoreTone(r.score))}>{scoreText(r.score)}</td>
                              <td className="px-3 py-2.5 text-right tabular-nums">
                                {r.negativeNow || r.negativeBefore ? (
                                  <span className={cn('inline-flex items-center gap-0.5', r.negativeNow > r.negativeBefore ? 'text-rose-600' : r.negativeNow < r.negativeBefore ? 'text-emerald-600' : 'text-gray-500')}>
                                    {r.negativeNow > r.negativeBefore ? <ArrowUpRight size={12} /> : r.negativeNow < r.negativeBefore ? <ArrowDownRight size={12} /> : <Minus size={12} />}{r.negativeNow}
                                  </span>
                                ) : <span className="text-gray-300">—</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
              </div>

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
                      {feed.slice(0, limit).map(m => <MentionCard key={m.id} m={m} t={t} locale={locale} showCompany={!companyId} />)}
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
        </div>
      )}

      {logOpen && (
        <LogMentionModal companies={companyList} defaultCompanyId={companyId} t={t} saving={saving} error={saveError}
          onSave={i => void save(i)} onClose={() => { if (!saving) setLogOpen(false); }} />
      )}
    </div>
  );
}

function Card({ title, note, action, className, children }: { title: string; note?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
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

function Tile({ i, label, value, ch, days, t, share, invert, neutral }: {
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
function ScoreTile({ score, prev, t, days }: { score: number | null; prev: number | null; t: RadarText; days: number }) {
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

function SentimentBar({ pos, neu, neg }: { pos: number; neu: number; neg: number }) {
  const total = pos + neu + neg || 1;
  return (
    <div className="mt-2 flex h-1.5 rounded-full overflow-hidden bg-gray-100" aria-hidden>
      <span style={{ width: `${(pos / total) * 100}%`, background: SENTIMENT_TONE.Positive.stroke }} />
      <span style={{ width: `${(neu / total) * 100}%`, background: SENTIMENT_TONE.Neutral.fill }} />
      <span style={{ width: `${(neg / total) * 100}%`, background: SENTIMENT_TONE.Negative.stroke }} />
    </div>
  );
}

function DirectionChip({ dir, kind, t }: { dir: 'up' | 'down' | 'flat'; kind: 'pos' | 'neg'; t: RadarText }) {
  const text = kind === 'neg' ? (dir === 'up' ? t.negRising : dir === 'down' ? t.negFalling : t.negFlat) : (dir === 'up' ? t.posRising : dir === 'down' ? t.posFalling : t.posFlat);
  const bad = (kind === 'neg' && dir === 'up') || (kind === 'pos' && dir === 'down');
  const good = (kind === 'neg' && dir === 'down') || (kind === 'pos' && dir === 'up');
  const Icon = dir === 'up' ? TrendingUp : dir === 'down' ? TrendingDown : Minus;
  return <span className={cn('inline-flex items-center gap-1 text-[11px] font-medium rounded-full px-2 py-0.5', bad ? 'bg-rose-50 text-rose-600' : good ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500')}><Icon size={11} />{text}</span>;
}

function ReputationCard({ rep, t, subtitle }: { rep: ReturnType<typeof reputation>; t: RadarText; subtitle: string }) {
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

function TopicList({ title, items, tone, empty }: { title: string; items: Array<{ topic: string; count: number }>; tone: string; empty: string }) {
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

// Investor portal only: founders never see it, and (like the other portfolio-wide
// investor pages) reviewers are kept out.
export default function SocialRadar() {
  const { isInvestor, isReviewer } = useAuth();
  if (!isInvestor || isReviewer) return <Navigate to="/" replace />;
  return <SocialRadarPage />;
}

