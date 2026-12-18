/**
 * Social Media Radar — pure logic (no I/O) over mentions of portfolio
 * companies. One CRM module, `Social_Media_Radar`, one record per mention
 * (platform, sentiment, score, text, author, link, date, engagement, topic and
 * where it came from — `Data_Origin`: "Dummy Data", "Live" or "Manual").
 *
 * Nothing here invents a figure: every count, score and trend is worked out
 * from the mentions passed in. A mention labelled "Dummy Data" is sample data
 * for testing and the UI must say so wherever it is shown (`isDummy`).
 */

export type Sentiment = 'Positive' | 'Negative' | 'Neutral';
export const SENTIMENTS: Sentiment[] = ['Positive', 'Negative', 'Neutral'];

export const PLATFORMS = ['X', 'LinkedIn', 'Reddit', 'Facebook', 'Instagram', 'YouTube', 'News', 'Review Site', 'Other'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const ORIGIN = { dummy: 'Dummy Data', live: 'Live', manual: 'Manual' } as const;

export interface Mention {
  id: string;
  title: string;
  companyId: string;
  companyName: string;
  platform: string;
  sentiment: Sentiment;
  /** -1 (very negative) … +1 (very positive); null when the source gave none. */
  score: number | null;
  text: string;
  authorName: string;
  authorHandle: string;
  url: string;
  /** ISO datetime. */
  postedAt: string;
  likes: number;
  comments: number;
  shares: number;
  reach: number;
  topic: string;
  origin: string;
}

export const isDummy = (m: Pick<Mention, 'origin'>) => m.origin === ORIGIN.dummy;

const DAY = 86_400_000;
const t = (iso: string) => { const n = Date.parse(iso); return Number.isFinite(n) ? n : 0; };

/** Likes + comments + shares — the simple engagement total shown on every post. */
export const engagement = (m: Pick<Mention, 'likes' | 'comments' | 'shares'>) => m.likes + m.comments + m.shares;
/** Weighted engagement used for ranking (a comment or share signals more than a like). */
const weight = (m: Mention) => m.likes + m.comments * 2 + m.shares * 3;

export interface Filters { companyId: string; platform: string; sentiment: string; query: string }

export function inWindow(ms: Mention[], from: number, to: number): Mention[] {
  return ms.filter(m => { const x = t(m.postedAt); return x >= from && x <= to; });
}

export function applyFilters(ms: Mention[], f: Filters): Mention[] {
  const q = f.query.trim().toLowerCase();
  return ms.filter(m => (!f.companyId || m.companyId === f.companyId)
    && (!f.platform || m.platform === f.platform)
    && (!f.sentiment || m.sentiment === f.sentiment)
    && (!q || `${m.text} ${m.authorName} ${m.authorHandle} ${m.topic} ${m.companyName}`.toLowerCase().includes(q)));
}

export interface Counts { total: number; positive: number; negative: number; neutral: number; engagement: number; reach: number }

export function counts(ms: Mention[]): Counts {
  const c: Counts = { total: ms.length, positive: 0, negative: 0, neutral: 0, engagement: 0, reach: 0 };
  for (const m of ms) {
    if (m.sentiment === 'Positive') c.positive++; else if (m.sentiment === 'Negative') c.negative++; else c.neutral++;
    c.engagement += engagement(m); c.reach += m.reach;
  }
  return c;
}

/**
 * Overall sentiment score, -100 … +100: (positive − negative) ÷ all mentions.
 * Neutral mentions dilute it. Null when there are no mentions (never 0).
 */
export function sentimentScore(ms: Mention[]): number | null {
  if (!ms.length) return null;
  const c = counts(ms);
  return Math.round(((c.positive - c.negative) / c.total) * 100);
}

export const scoreBand = (s: number | null): 'positive' | 'mixed' | 'negative' | 'none' =>
  s === null ? 'none' : s >= 20 ? 'positive' : s <= -20 ? 'negative' : 'mixed';

/** A value now vs the same-length window before it; pct null when the earlier value is 0. */
export interface Change { now: number; before: number; pct: number | null }
export const change = (now: number, before: number): Change => ({ now, before, pct: before === 0 ? null : Math.round(((now - before) / before) * 100) });

// ─── Trends ──────────────────────────────────────────────────────────────────

export interface TrendPoint { key: string; start: number; positive: number; negative: number; neutral: number; score: number | null }

/**
 * Mentions bucketed by day (windows up to 31 days) or by week, oldest first,
 * empty buckets included. With daily buckets the score is the rolling 7-day
 * score (a single post would otherwise swing a day to ±100); pass every
 * mention, not just the window, so the first days have their trailing week.
 */
export function trendSeries(ms: Mention[], from: number, to: number): TrendPoint[] {
  const span = to - from;
  const step = span <= 31 * DAY ? DAY : 7 * DAY;
  const start0 = new Date(from); start0.setHours(0, 0, 0, 0);
  const out: TrendPoint[] = [];
  for (let s = start0.getTime(); s <= to; s += step) {
    const bucket = ms.filter(m => { const x = t(m.postedAt); return x >= s && x < s + step; });
    const c = counts(bucket);
    const scored = step === DAY ? ms.filter(m => { const x = t(m.postedAt); return x >= s - 6 * DAY && x < s + step; }) : bucket;
    out.push({ key: new Date(s).toISOString().slice(0, 10), start: s, positive: c.positive, negative: c.negative, neutral: c.neutral, score: sentimentScore(scored) });
  }
  return out;
}

/** Is negative (or positive) talk growing? Compares the latest half of the window with the earlier half. */
export function direction(ms: Mention[], from: number, to: number, sentiment: Sentiment): 'up' | 'down' | 'flat' {
  const mid = from + (to - from) / 2;
  const a = inWindow(ms, from, mid).filter(m => m.sentiment === sentiment).length;
  const b = inWindow(ms, mid, to).filter(m => m.sentiment === sentiment).length;
  if (b > a * 1.25 && b - a >= 2) return 'up';
  if (b < a * 0.8 && a - b >= 2) return 'down';
  return 'flat';
}

// ─── Discussions, companies, reputation ─────────────────────────────────────

export interface Discussion {
  topic: string; companyId: string; companyName: string; count: number; positive: number; negative: number; neutral: number;
  engagement: number; score: number | null; latest: string; topMention: Mention;
  /** Mentions in the newest 7 days vs the 7 before them. */
  recent: number; earlier: number;
}

/** Topics people are talking about, ranked by weighted engagement; "trending" ones grew in the last 7 days. */
export function discussions(ms: Mention[], now: number): Discussion[] {
  const groups = new Map<string, Mention[]>();
  for (const m of ms) {
    const k = `${m.companyId}|${m.topic || '—'}`;
    groups.set(k, [...(groups.get(k) ?? []), m]);
  }
  return [...groups.values()].map(g => {
    const c = counts(g);
    const sorted = [...g].sort((a, b) => weight(b) - weight(a));
    return {
      topic: g[0].topic || '—', companyId: g[0].companyId, companyName: g[0].companyName, count: g.length,
      positive: c.positive, negative: c.negative, neutral: c.neutral, engagement: c.engagement, score: sentimentScore(g),
      latest: g.map(m => m.postedAt).sort().at(-1) ?? '', topMention: sorted[0],
      recent: inWindow(g, now - 7 * DAY, now).length, earlier: inWindow(g, now - 14 * DAY, now - 7 * DAY).length,
    };
  }).sort((a, b) => (b.recent - b.earlier) - (a.recent - a.earlier) || b.engagement - a.engagement);
}

export interface CompanyActivity {
  companyId: string; companyName: string; counts: Counts; score: number | null;
  negativeNow: number; negativeBefore: number; lastMention: string; dummy: boolean;
}

/** One row per company (including companies with no mentions), most active first. */
export function companyActivity(ms: Mention[], companies: Array<{ id: string; name: string }>, now: number, windowDays: number): CompanyActivity[] {
  const from = now - windowDays * DAY;
  const rows = companies.map(co => {
    const all = ms.filter(m => m.companyId === co.id);
    const cur = inWindow(all, from, now);
    return {
      companyId: co.id, companyName: co.name, counts: counts(cur), score: sentimentScore(cur),
      negativeNow: inWindow(all, now - 7 * DAY, now).filter(m => m.sentiment === 'Negative').length,
      negativeBefore: inWindow(all, now - 14 * DAY, now - 7 * DAY).filter(m => m.sentiment === 'Negative').length,
      lastMention: all.map(m => m.postedAt).sort().at(-1) ?? '', dummy: all.some(isDummy),
    };
  });
  return rows.sort((a, b) => b.counts.total - a.counts.total || a.companyName.localeCompare(b.companyName));
}

export interface Reputation {
  score: number | null; previous: number | null; trend: 'improving' | 'declining' | 'steady' | 'unknown';
  praised: Array<{ topic: string; count: number }>; criticised: Array<{ topic: string; count: number }>;
  platforms: Array<{ platform: string; count: number; score: number | null }>;
}

/** How perception is moving: this window vs the one before, and what people praise / criticise. */
export function reputation(ms: Mention[], now: number, windowDays: number): Reputation {
  const cur = inWindow(ms, now - windowDays * DAY, now);
  const prev = inWindow(ms, now - 2 * windowDays * DAY, now - windowDays * DAY);
  const score = sentimentScore(cur), previous = sentimentScore(prev);
  const trend = score === null || previous === null ? 'unknown' : score - previous >= 10 ? 'improving' : previous - score >= 10 ? 'declining' : 'steady';
  const topicCount = (s: Sentiment) => {
    const m = new Map<string, number>();
    for (const x of cur) if (x.sentiment === s) m.set(x.topic || '—', (m.get(x.topic || '—') ?? 0) + 1);
    return [...m.entries()].map(([topic, count]) => ({ topic, count })).sort((a, b) => b.count - a.count).slice(0, 4);
  };
  const byPlatform = new Map<string, Mention[]>();
  for (const x of cur) byPlatform.set(x.platform, [...(byPlatform.get(x.platform) ?? []), x]);
  return {
    score, previous, trend, praised: topicCount('Positive'), criticised: topicCount('Negative'),
    platforms: [...byPlatform.entries()].map(([platform, g]) => ({ platform, count: g.length, score: sentimentScore(g) })).sort((a, b) => b.count - a.count),
  };
}

// ─── Alerts ──────────────────────────────────────────────────────────────────

export interface RadarAlert {
  /** Stable id for one alert in one week — used so the same alert notifies only once. */
  key: string;
  kind: 'negativeSpike' | 'viralNegative';
  companyId: string; companyName: string;
  current: number; previous: number;
  topic: string; mention: Mention | null; dummy: boolean;
}

/** ISO year-week, for alert keys. */
export function isoWeek(ms: number): string {
  const d = new Date(ms); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-W${String(Math.ceil(((d.getTime() - y.getTime()) / DAY + 1) / 7)).padStart(2, '0')}`;
}

export const SPIKE_MIN = 3;
export const VIRAL_MIN_ENGAGEMENT = 250;

/**
 * - Negative spike: at least 3 negative mentions in the last 7 days and at
 *   least double the 7 days before.
 * - Important negative discussion: a negative post in the last 7 days with
 *   250+ likes, comments and shares.
 */
export function alerts(ms: Mention[], now: number): RadarAlert[] {
  const out: RadarAlert[] = [];
  const week = isoWeek(now);
  const byCompany = new Map<string, Mention[]>();
  for (const m of ms) byCompany.set(m.companyId, [...(byCompany.get(m.companyId) ?? []), m]);
  for (const [companyId, g] of byCompany) {
    const recentNeg = inWindow(g, now - 7 * DAY, now).filter(m => m.sentiment === 'Negative');
    const earlierNeg = inWindow(g, now - 14 * DAY, now - 7 * DAY).filter(m => m.sentiment === 'Negative');
    const companyName = g[0].companyName;
    if (recentNeg.length >= SPIKE_MIN && recentNeg.length >= earlierNeg.length * 2) {
      const topics = new Map<string, number>();
      for (const m of recentNeg) topics.set(m.topic, (topics.get(m.topic) ?? 0) + 1);
      const topic = [...topics.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
      out.push({ key: `spike|${companyId}|${week}`, kind: 'negativeSpike', companyId, companyName, current: recentNeg.length, previous: earlierNeg.length, topic, mention: null, dummy: recentNeg.some(isDummy) });
    }
    const viral = [...recentNeg].sort((a, b) => engagement(b) - engagement(a))[0];
    if (viral && engagement(viral) >= VIRAL_MIN_ENGAGEMENT) {
      out.push({ key: `viral|${viral.id}`, kind: 'viralNegative', companyId, companyName, current: engagement(viral), previous: 0, topic: viral.topic, mention: viral, dummy: isDummy(viral) });
    }
  }
  return out;
}

export { DAY };
