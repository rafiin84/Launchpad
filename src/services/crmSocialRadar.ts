/**
 * Social Media Radar — CRM I/O for the one module behind the feature,
 * `Social_Media_Radar` (profiles: Administrator, Standard, Investor — founders
 * have no access). One record per public mention of a portfolio company,
 * linked by the `Company` lookup (→ Portfolios).
 *
 * Where mentions come from (`Data_Origin`):
 *  - "Live"       — written by a social-listening integration. None is
 *                   configured yet: X, LinkedIn, Reddit and Facebook all need
 *                   API credentials and a scheduled job that writes here.
 *  - "Manual"     — an investor logged a post they found (`logMention`).
 *  - "Dummy Data" — sample data for testing; always labelled as such in the UI.
 * The dashboard reads all of them the same way with the investor's own token,
 * so Zoho's profile and sharing rules decide what each investor sees.
 */
import { zohoCreate, zohoList, fetchModuleAccess, type ZohoRecord } from './zohoApi';
import { addNotification, getNotifications } from './notifications';
import { ORIGIN, isoWeek, type Mention, type RadarAlert, type Sentiment } from '../lib/socialRadar';

export const RADAR_MODULE = 'Social_Media_Radar';

const FIELDS = [
  'Name', 'Company', 'Platform', 'Sentiment', 'Sentiment_Score', 'Post_Text', 'Author_Name', 'Author_Handle', 'Post_URL',
  'Posted_At', 'Likes', 'Comments_Count', 'Shares', 'Reach', 'Topic', 'Data_Origin',
].join(',');

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const int = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const lookup = (v: unknown) => (v && typeof v === 'object' ? v as { id?: string; name?: string } : null);
const asSentiment = (v: unknown): Sentiment => (v === 'Positive' || v === 'Negative' ? v : 'Neutral');

function fromRecord(r: ZohoRecord): Mention {
  const co = lookup(r['Company']);
  const score = r['Sentiment_Score'] === null || r['Sentiment_Score'] === undefined || r['Sentiment_Score'] === '' ? null : Number(r['Sentiment_Score']);
  return {
    id: r.id, title: str(r['Name']), companyId: str(co?.id), companyName: str(co?.name),
    platform: str(r['Platform']) || 'Other', sentiment: asSentiment(r['Sentiment']), score: Number.isFinite(score) ? score : null,
    text: str(r['Post_Text']), authorName: str(r['Author_Name']), authorHandle: str(r['Author_Handle']), url: str(r['Post_URL']),
    postedAt: str(r['Posted_At']), likes: int(r['Likes']), comments: int(r['Comments_Count']), shares: int(r['Shares']), reach: int(r['Reach']),
    topic: str(r['Topic']), origin: str(r['Data_Origin']),
  };
}

/** Every mention the investor's token can read (up to 1,000, newest first). */
export async function fetchMentions(): Promise<Mention[]> {
  const out: ZohoRecord[] = [];
  for (let page = 1; page <= 5; page++) {
    const batch = await zohoList(RADAR_MODULE, { fields: FIELDS, per_page: '200', page: String(page), sort_by: 'Created_Time', sort_order: 'desc' });
    out.push(...batch);
    if (batch.length < 200) break;
  }
  return out.map(fromRecord).filter(m => m.postedAt).sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}

/**
 * One company's mentions (its Portfolios record id = the mention's `Company`
 * lookup). A plain list + client-side filter: Zoho's search API can't match on
 * a lookup field, and filtering only narrows what the investor's token already
 * returned.
 */
export async function fetchCompanyMentions(companyId: string): Promise<Mention[]> {
  return (await fetchMentions()).filter(m => m.companyId === companyId);
}

export const fetchRadarAccess = () => fetchModuleAccess(RADAR_MODULE);

export interface MentionInput {
  companyId: string; platform: string; sentiment: Sentiment; text: string; authorName: string; url: string;
  postedAt: string; likes: number | null; comments: number | null; shares: number | null; topic: string;
}

/** Zoho wants yyyy-MM-ddTHH:mm:ss±HH:mm. */
const zohoDateTime = (local: string) => {
  const d = new Date(local);
  const off = -d.getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${off >= 0 ? '+' : '-'}${pad(off / 60)}:${pad(off % 60)}`;
};

/** An investor logs a real post they found. The score is set from the sentiment they chose (no model runs). */
export async function logMention(i: MentionInput): Promise<string> {
  const score = i.sentiment === 'Positive' ? 0.6 : i.sentiment === 'Negative' ? -0.6 : 0;
  const payload: Record<string, unknown> = {
    Name: `${i.platform} · ${i.topic.trim() || 'Mention'} · ${i.postedAt.slice(0, 10)}`.slice(0, 120),
    Company: { id: i.companyId }, Platform: i.platform, Sentiment: i.sentiment, Sentiment_Score: score,
    Post_Text: i.text.trim(), Author_Name: i.authorName.trim() || null, Post_URL: i.url.trim() || null,
    Posted_At: zohoDateTime(i.postedAt), Likes: i.likes, Comments_Count: i.comments, Shares: i.shares,
    Topic: i.topic.trim() || null, Data_Origin: ORIGIN.manual,
  };
  for (const k of Object.keys(payload)) if (payload[k] === null) delete payload[k];
  return zohoCreate(RADAR_MODULE, payload);
}

const SEEN_KEY = 'lp_radar_alerts_notified';

/**
 * Raise an in-app notification for this week's alerts — one per company per
 * week, shared by the whole investor team: before posting, the existing
 * notifications are checked for the same title, so two investors opening the
 * radar don't both notify. Never blocks the page.
 */
export async function notifyAlerts(list: RadarAlert[], actor: string): Promise<void> {
  if (!list.length) return;
  let seen: string[] = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch { /* per-browser memo only */ }
  const byCompany = new Map<string, RadarAlert[]>();
  for (const a of list) byCompany.set(a.companyId, [...(byCompany.get(a.companyId) ?? []), a]);
  const pending = [...byCompany.values()].map(g => ({ g, title: alertTitle(g[0]) })).filter(x => !seen.includes(x.title));
  if (!pending.length) return;
  try {
    const existing = new Set((await getNotifications()).map(n => n.title));
    for (const { g, title } of pending) {
      if (!existing.has(title)) {
        const spike = g.find(a => a.kind === 'negativeSpike');
        const viral = g.find(a => a.kind === 'viralNegative');
        const parts = [
          spike && `${spike.current} negative mentions in the last 7 days (was ${spike.previous})${spike.topic ? `, mostly about "${spike.topic}"` : ''}`,
          viral && `a negative ${viral.mention?.platform ?? ''} post with ${viral.current} interactions`,
        ].filter(Boolean);
        await addNotification({
          type: 'company_update', title, message: `${g[0].companyName}: ${parts.join('; ')}.${g[0].dummy ? ' (Dummy Data – For Testing Only)' : ''}`,
          actor, actorRole: 'investor', targetRole: 'investor', link: `/portfolio/${g[0].companyId}?tab=social`,
        });
      }
      seen.push(title);
    }
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen.slice(-50))); } catch { /* ignore */ }
    window.dispatchEvent(new Event('notifications-updated'));
  } catch { /* an alert notification never breaks the dashboard */ }
}

/** One title per company per week (the alert key carries the week). */
function alertTitle(a: RadarAlert): string {
  const week = isoWeek(Date.now());
  return `${a.dummy ? '[DEMO] ' : ''}Social Media Radar alert · ${a.companyName} · ${week}`;
}
