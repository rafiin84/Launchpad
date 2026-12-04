/**
 * The investor dashboard's deal-flow board (Edda-style) — pure helpers, no I/O.
 *
 * Each card shows the deal's *next task*: the earliest open Tasks & Calendar
 * item linked to the deal (`Related_Deal`), overdue ones first; when the deal
 * has none, the deal's own Next Action / Next Action Date. Nothing here is
 * stored — it is worked out from the records each time the board loads.
 */
import { taskStatus, type TaskCore } from './tasksCalendar';
import { nextActionState } from './dealPipeline';

export type NextTaskState = 'overdue' | 'today' | 'upcoming' | 'undated';

export interface NextTask {
  subject: string;
  /** The due/start moment, or null when it has no date. */
  at: Date | null;
  state: NextTaskState;
  /** Who it is assigned to ('' = nobody / unknown). */
  assignee: string;
  /** Where it came from — a Tasks & Calendar item (its id) or the deal's own next-action fields. */
  from: { kind: 'task'; taskId: string } | { kind: 'deal' };
}

export interface BoardTask extends TaskCore {
  id: string;
  subject: string;
  assignedName: string;
  founderAssignee: string;
  links: { deal?: { id: string } };
}

export interface BoardDeal {
  id: string;
  stage: string;
  nextAction: string;
  nextActionDate: string;
}

const RANK: Record<NextTaskState, number> = { overdue: 0, today: 1, upcoming: 2, undated: 3 };

/** Tasks grouped by the deal they're linked to, so a board of N deals reads the task list once. */
export function tasksByDeal<T extends BoardTask>(tasks: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const t of tasks) {
    const id = t.links.deal?.id;
    if (!id) continue;
    const list = m.get(id);
    if (list) list.push(t); else m.set(id, [t]);
  }
  return m;
}

function dateOnly(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** The one task a card shows; null when the deal has nothing to do next. */
export function nextTaskFor(deal: BoardDeal, linked: BoardTask[], now = new Date()): NextTask | null {
  const open = linked
    .map(t => ({ t, s: taskStatus(t, now) }))
    .filter(({ s }) => s.state === 'overdue' || s.state === 'today' || s.state === 'upcoming' || s.state === 'undated')
    .map(({ t, s }) => ({
      t, state: s.state as NextTaskState,
      at: s.occurrence ? (s.state === 'overdue' ? s.occurrence.dueAt : s.occurrence.start) : null,
    }))
    .sort((a, b) => RANK[a.state] - RANK[b.state]
      || (a.at && b.at ? a.at.getTime() - b.at.getTime() : a.at ? -1 : b.at ? 1 : 0));
  const first = open[0];
  if (first) {
    return {
      subject: first.t.subject, at: first.at, state: first.state,
      assignee: first.t.assignedName || first.t.founderAssignee || '',
      from: { kind: 'task', taskId: first.t.id },
    };
  }
  const st = nextActionState(deal.nextAction, deal.nextActionDate, deal.stage, now);
  if (st === 'none') return null;
  return { subject: deal.nextAction, at: dateOnly(deal.nextActionDate), state: st, assignee: '', from: { kind: 'deal' } };
}

/** "Total: …" for a column — compact, one figure per currency, never summed across currencies. */
export function compactTotal(items: Array<{ currency: string; amount: number }>, locale: string): string {
  return items.map(({ currency, amount }) => {
    try {
      if (/^[A-Z]{3}$/.test(currency)) {
        return new Intl.NumberFormat(locale, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(amount);
      }
    } catch { /* fall through */ }
    return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(amount);
  }).join(' · ');
}

/** Lead and co-investors named on deals, for the Investors filter (co-investors are comma/semicolon separated text). */
export function investorNames(deals: Array<{ leadInvestor: string; coInvestors: string }>): string[] {
  const set = new Map<string, string>();
  for (const d of deals) {
    for (const name of [d.leadInvestor, ...d.coInvestors.split(/[,;\n]/)]) {
      const n = name.trim();
      if (n) set.set(n.toLowerCase(), n);
    }
  }
  return [...set.values()].sort((a, b) => a.localeCompare(b));
}

export function dealHasInvestor(d: { leadInvestor: string; coInvestors: string }, name: string): boolean {
  const n = name.trim().toLowerCase();
  return [d.leadInvestor, ...d.coInvestors.split(/[,;\n]/)].some(x => x.trim().toLowerCase() === n);
}

/** Soft avatar fills like the reference design, picked steadily per name. */
const AVATAR_TONES = ['bg-yellow-200 text-yellow-900', 'bg-violet-200 text-violet-900', 'bg-orange-200 text-orange-900', 'bg-emerald-200 text-emerald-900', 'bg-sky-200 text-sky-900', 'bg-rose-200 text-rose-900'];
export function avatarTone(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
