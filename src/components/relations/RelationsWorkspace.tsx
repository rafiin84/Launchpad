import { useMemo, useRef, useState } from 'react';
import { Inbox, Search } from 'lucide-react';
import { Pill } from '../reports/reportUi';
import {
  awaiting, isOverdue, isRequest, isUnread, matchesFilter, requestProgress, sortInbox,
  type Filter, type RelationItem, type Role,
} from '../../lib/investorRelations';
import { markRead } from '../../services/crmInvestorRelations';
import { cn } from '../../lib/cn';
import RelationDetail from './RelationDetail';
import { STATUS_TONE, TYPE_META, formatWhen, statusLabel, type RelText } from './relationsFormat';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The two-pane inbox shared by both sides: filters + list on the left, the
 * selected item on the right (one pane at a time on small screens). Opening an
 * item with new activity from the other side records that I've read it.
 */
export default function RelationsWorkspace({ role, items, t, locale, user, companyName, reload, toolbar }: {
  role: Role; items: RelationItem[]; t: RelText; locale: string; user: { name: string; email: string }; companyName: string;
  reload: () => Promise<void>; toolbar?: React.ReactNode;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const readOnce = useRef(new Set<string>());

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortInbox(items, role).filter(i => matchesFilter(i, filter, role)
      && (!q || [i.subject, i.body, i.authorName, ...i.thread.map(x => x.body)].some(x => x.toLowerCase().includes(q))));
  }, [items, filter, query, role]);
  const selected = items.find(i => i.id === selectedId) ?? null;

  const counts: Record<Filter, number> = useMemo(() => {
    const c = { all: 0, awaiting: 0, updates: 0, messages: 0, meetings: 0, requests: 0 } as Record<Filter, number>;
    for (const f of Object.keys(c) as Filter[]) c[f] = items.filter(i => matchesFilter(i, f, role)).length;
    return c;
  }, [items, role]);

  function open(i: RelationItem) {
    setSelectedId(i.id);
    if (isUnread(i, role) && !readOnce.current.has(i.id)) {
      readOnce.current.add(i.id);
      void markRead(i, role).then(reload).catch(() => undefined);
    }
  }

  const filters: Array<[Filter, string]> = [['all', t.fAll], ['awaiting', t.fAwaiting], ['updates', t.fUpdates], ['messages', t.fMessages], ['meetings', t.fMeetings], ['requests', t.fRequests]];

  return (
    <div className="bg-white border border-gray-100 rounded-3xl shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-gray-100">
        <div className="flex gap-1 overflow-x-auto max-w-full" role="tablist">
          {filters.map(([f, label]) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
              className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors',
                filter === f ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100', f === 'awaiting' && counts.awaiting > 0 && filter !== f && 'text-amber-700')}>
              {label}{counts[f] > 0 && <span className={cn('text-[10px] rounded-full px-1.5', filter === f ? 'bg-white/20' : 'bg-gray-100 text-gray-500')}>{counts[f]}</span>}
            </button>
          ))}
        </div>
        {toolbar}
      </div>

      <div className="grid lg:grid-cols-[22rem_1fr] min-h-[30rem]">
        <div className={cn('border-r border-gray-100 flex flex-col', selected && 'hidden lg:flex')}>
          <div className="p-3 border-b border-gray-50">
            <label className="flex items-center gap-2 bg-gray-50 rounded-full px-3 py-2">
              <Search size={13} className="text-gray-400" />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.search} aria-label={t.search} className="bg-transparent text-sm outline-none flex-1 min-w-0" />
            </label>
          </div>
          {visible.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-gray-400">
              <Inbox size={22} className="mb-2 text-gray-300" /><p className="text-xs">{t.inboxEmpty}</p>
            </div>
          ) : (
            <ul className="flex-1 overflow-y-auto max-h-[40rem] divide-y divide-gray-50">
              {visible.map(i => <InboxRow key={i.id} item={i} role={role} active={i.id === selectedId} t={t} locale={locale} onOpen={() => open(i)} />)}
            </ul>
          )}
        </div>
        <div className={cn('min-w-0', !selected && 'hidden lg:block')}>
          {selected ? (
            <RelationDetail key={selected.id} item={selected} role={role} t={t} locale={locale} user={user} companyName={companyName}
              onBack={() => setSelectedId('')} reload={reload} />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-10 text-gray-400">
              <svg aria-hidden viewBox="0 0 120 80" className="w-28 h-20 mb-3">
                <rect x="10" y="14" width="64" height="40" rx="10" fill="#e0e7ff" /><rect x="46" y="30" width="64" height="40" rx="10" fill="#d1fae5" />
                <circle cx="28" cy="34" r="3" fill="#a5b4fc" /><circle cx="40" cy="34" r="3" fill="#a5b4fc" /><circle cx="52" cy="34" r="3" fill="#a5b4fc" />
                <path d="M62 46 h36 M62 54 h24" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" />
              </svg>
              <p className="text-sm">{t.selectPrompt}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InboxRow({ item, role, active, t, locale, onOpen }: { item: RelationItem; role: Role; active: boolean; t: RelText; locale: string; onOpen: () => void }) {
  const meta = TYPE_META[item.type] ?? TYPE_META.Message;
  const unread = isUnread(item, role);
  const last = item.thread[item.thread.length - 1];
  const snippet = last ? `${last.role === role ? `${t.you}: ` : ''}${last.body}` : item.body || item.highlights || item.meetingSummary;
  const when = item.type === 'Meeting' && item.meetingStart ? item.meetingStart : item.lastActivityAt || item.createdTime;
  const progress = item.type === 'Information Request' ? requestProgress(item) : null;
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={active}
        className={cn('w-full text-left flex gap-3 px-4 py-3 transition-colors', active ? 'bg-indigo-50/60' : 'hover:bg-gray-50')}>
        <span className={cn('relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0', meta.tile)}>
          <meta.icon size={15} />
          {unread && <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-indigo-500 ring-2 ring-white" aria-label={t.newBadge} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className={cn('text-sm truncate', unread ? 'font-bold text-gray-900' : 'font-medium text-gray-800')}>{item.subject}</p>
            <span className="text-[10px] text-gray-400 whitespace-nowrap">{formatWhen(when, locale, false)}</span>
          </div>
          {snippet && <p className="text-xs text-gray-500 truncate mt-0.5">{snippet}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Pill tone={STATUS_TONE[item.status] ?? 'gray'}>{statusLabel(t, item.status)}</Pill>
            {awaiting(item, role) && <span className="text-[10px] font-semibold text-amber-700">● {t.fAwaiting}</span>}
            {isRequest(item) && isOverdue(item, today()) && <span className="text-[10px] font-semibold text-rose-600">{t.overdue}</span>}
            {progress && progress.total > 0 && <span className="text-[10px] text-gray-500">{progress.done}/{progress.total}</span>}
            {item.thread.length > 0 && <span className="text-[10px] text-gray-400">{t.replyCount.replace('{n}', String(item.thread.length))}</span>}
          </div>
        </div>
      </button>
    </li>
  );
}
