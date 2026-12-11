import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle, AlertTriangle, CalendarCheck, CalendarDays, CalendarRange, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  Clock, Download, List, Lock, Plus, RefreshCw, Search, Users, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { usePageTitle } from '../context/PageTitleContext';
import { useTaskAlerts } from '../context/TaskAlertsContext';
import { cn } from '../lib/cn';
import { CTA_PRIMARY, CTA_SECONDARY } from '../components/ui/cta';
import { useHeaderInPage } from '../lib/useHeaderInPage';
import { HeaderActions } from '../components/layout/DesktopHeader';
import {
  COMPLETED, ITEM_TYPES, PRIORITIES, STATUSES, TaskFieldFullError, addDays, dateKey, isClosed, isRecurring,
  AUDIENCE, isFounderAuthored, startOfDay, startOfWeek, taskPermissions, type ChecklistItem, type ModuleAccess, type OccurrenceMark, type Viewer,
} from '../lib/tasksCalendar';
import {
  LINK_KINDS, addComment, createTask, deleteTask, emptyTaskInput, fetchTask, fetchTaskAccess, fetchTasks, inputFromTask,
  NoFounderContactError, isTaskPermissionError, markOccurrence, rescheduleTask, saveChecklist, setTaskStatus, updateTask,
  type LinkKind, type TaskInput, type TaskItem, type WriteContext,
} from '../services/crmTasksCalendar';
import { fetchCrmUserDirectory, portalGetById, zohoList, type CrmUserLite } from '../services/zohoApi';
import { findCompanyRecordIdForEmail } from '../services/founderCompanyLookup';
import { fetchFounderDeadlines } from '../services/founderDeadlines';
import { fetchTeam } from '../services/crmInvestorRelations';
import { getApplications } from '../services/investmentApplications';
import { fetchCRMPortfolio } from '../services/crmPortfolio';
import { fetchPipelineDeals } from '../services/crmDealPipeline';
import { fetchInvestments } from '../services/crmInvestments';
import { fetchMeetings } from '../services/crmInvestmentCommittee';
import { fetchCRMFounders } from '../services/crmFounders';
import { toCsv } from '../lib/portfolioFormat';
import TaskList from '../components/tasks/TaskList';
import TaskSideRail from '../components/tasks/TaskSideRail';
import TaskCalendar from '../components/tasks/TaskCalendar';
import TaskDrawer from '../components/tasks/TaskDrawer';
import TaskFormModal, { type LinkChoices } from '../components/tasks/TaskFormModal';
import { label, type CalendarMode } from '../components/tasks/taskFormat';
import { isDelegated, isMine, toView, type TaskView } from '../components/tasks/taskView';
import { tileTone } from '../components/ui/tones';

type ViewMode = 'list' | CalendarMode;
type Scope = 'mine' | 'delegated' | 'all';
const VIEW_KEY = 'lp_tasks_view';
const SCOPE_KEY = 'lp_tasks_scope';
const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

function loadPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try { const v = localStorage.getItem(key) as T | null; return v && allowed.includes(v) ? v : fallback; } catch { return fallback; }
}
function savePref(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* per-browser convenience only */ }
}

function TasksCalendarPage() {
  const { t: all, language } = useLanguage();
  const t = all.tasks;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const { currentUser, isReviewer, isCrmAdmin, viewerRole, isFounder, zohoEmail, portalSession } = useAuth();
  const navigate = useNavigate();
  // A founder's identity is their portal login email (see CLAUDE.md "Portal restrictions").
  const myEmail = isFounder ? (zohoEmail || portalSession?.email || currentUser.email || '') : currentUser.email;
  const { setPageTitle } = usePageTitle();
  useHeaderInPage();
  const alerts = useTaskAlerts();
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    setPageTitle(t.title, t.intro);
    return () => setPageTitle(null);
  }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [access, setAccess] = useState<ModuleAccess>({ canCreate: null, canEdit: null, canDelete: null });
  const [users, setUsers] = useState<CrmUserLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());

  const [mode, setMode] = useState<ViewMode>(() => loadPref(VIEW_KEY, ['list', 'month', 'week', 'day'] as const, 'list'));
  const [scope, setScope] = useState<Scope>(() => loadPref(SCOPE_KEY, ['mine', 'delegated', 'all'] as const, 'mine'));
  const [anchor, setAnchorRaw] = useState(() => startOfDay(new Date()));
  /** The month the side rail's mini calendar shows; follows the main calendar. */
  const [railMonth, setRailMonth] = useState(() => startOfDay(new Date()));
  const setAnchor = (d: Date) => { setAnchorRaw(d); setRailMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [assignee, setAssignee] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  /** The full record (comments, history, description) for the open drawer; `failed` when the fetch failed. */
  const [detail, setDetail] = useState<{ id: string; item: TaskItem | null; failed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [drawerNotice, setDrawerNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const [form, setForm] = useState<{ mode: 'add' | 'edit'; id?: string; initial: TaskInput } | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [linkChoices, setLinkChoices] = useState<LinkChoices>({});
  const [linksLoading, setLinksLoading] = useState(false);
  const [linksLoaded, setLinksLoaded] = useState(false);

  const viewer: Viewer = useMemo(() => ({ email: myEmail, isAdmin: !isFounder && isCrmAdmin, isReviewer, isFounder }), [myEmail, isCrmAdmin, isReviewer, isFounder]);

  // Founders: their company record and own Contact (the portal link), plus read-only deadlines from their other modules.
  const [founderLink, setFounderLink] = useState<{ companyId: string; contactId: string } | null>(null);
  const [deadlines, setDeadlines] = useState<TaskItem[]>([]);
  /** The investor team the founder may assign items to (from Investor Relations). */
  const [investorContacts, setInvestorContacts] = useState<Array<{ name: string; email: string; title: string }>>([]);
  useEffect(() => {
    if (!isFounder || !myEmail) return;
    let live = true;
    void (async () => {
      const companyId = await findCompanyRecordIdForEmail(myEmail);
      if (!companyId || !live) return;
      const rec = await portalGetById('Founder_Companies', companyId, 'Contact').catch(() => null);
      const contact = rec?.['Contact'];
      const contactId = contact && typeof contact === 'object' ? String((contact as Record<string, unknown>).id ?? '') : '';
      if (live) setFounderLink({ companyId, contactId });
      void fetchTeam(companyId).then(team => { if (live) setInvestorContacts(team.map(c => ({ name: c.name, email: c.email, title: c.title }))); }).catch(() => undefined);
      const extra = await fetchFounderDeadlines(companyId, { request: t.dlRequest, milestone: t.dlMilestone, roundClose: t.dlRoundClose, financeDue: t.dlFinance }, locale, dateKey(new Date())).catch(() => []);
      if (live) setDeadlines(extra);
    })();
    return () => { live = false; };
  }, [isFounder, myEmail, t.dlRequest, t.dlMilestone, t.dlRoundClose, t.dlFinance, locale]);

  const ctx: WriteContext = { actor: { name: currentUser.name, email: myEmail }, viewer, access, founder: founderLink ?? undefined };
  const canCreate = access.canCreate !== false;
  const selectedId = params.get('item');

  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), 60000); return () => window.clearInterval(id); }, []);

  /** Loads everything; resolves with the CRM user list (empty on failure). */
  const load = useCallback(async (): Promise<CrmUserLite[]> => {
    setLoading(true); setError('');
    try {
      const [list, acc, us] = await Promise.all([fetchTasks(), fetchTaskAccess(), isFounder ? Promise.resolve([] as CrmUserLite[]) : fetchCrmUserDirectory().catch(() => [] as CrmUserLite[])]);
      const sorted = [...us].sort((a, b) => a.full_name.localeCompare(b.full_name));
      setTasks(list); setAccess(acc); setUsers(sorted);
      return sorted;
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.loadFailed);
      return [];
    } finally {
      setLoading(false);
    }
  }, [t.loadFailed, isFounder]);


  // ?item= opens the drawer; fetch the full record for it.
  useEffect(() => {
    if (!selectedId || selectedId.startsWith('ext:')) return;
    let live = true;
    fetchTask(selectedId)
      .then(item => { if (live) setDetail({ id: selectedId, item, failed: false }); })
      .catch(() => { if (live) setDetail({ id: selectedId, item: null, failed: true }); });
    return () => { live = false; };
  }, [selectedId]);
  const detailItem = detail?.id === selectedId ? detail.item : null;
  const detailLoading = !!selectedId && detail?.id !== selectedId;

  const loadLinks = useCallback(async () => {
    if (linksLoaded || linksLoading) return;
    if (isFounder) { setLinksLoaded(true); return; }
    setLinksLoading(true);
    const safe = <T,>(p: Promise<T>) => p.catch(() => undefined);
    const [apps, companies, deals, investments, meetings, founders, founderCompanies] = await Promise.all([
      safe(getApplications(true, undefined, viewerRole)),
      isReviewer ? undefined : safe(fetchCRMPortfolio()),
      isReviewer ? undefined : safe(fetchPipelineDeals()),
      isReviewer ? undefined : safe(fetchInvestments()),
      isReviewer ? undefined : safe(fetchMeetings()),
      safe(fetchCRMFounders()),
      isReviewer ? undefined : safe(zohoList('Founder_Companies', { per_page: '200', fields: 'Name,Contact' })),
    ]);
    const by = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
    const c: LinkChoices = {};
    if (apps) c.application = apps.filter(a => a.status !== 'draft').map(a => ({ id: a.id, label: [a.companyName, a.founderName].filter(Boolean).join(' · ') || a.id })).sort(by);
    if (companies) c.company = companies.map(x => ({ id: x.id, label: x.companyName || x.id })).sort(by);
    if (deals) c.deal = deals.map(x => ({ id: x.id, label: x.name || x.companyName || x.id })).sort(by);
    if (investments) c.investment = investments.map(x => ({ id: x.id, label: [x.reference, x.companyName].filter(Boolean).join(' · ') || x.id })).sort(by);
    if (meetings) c.icMeeting = meetings.map(x => ({ id: x.id, label: [x.title, x.date].filter(Boolean).join(' · ') || x.id })).sort(by);
    if (founders) c.founder = founders.map(x => ({ id: x.id, label: `${x.firstName} ${x.lastName}`.trim() || x.email || x.id })).sort(by);
    // Companies a shared item can be sent to: only founder profiles linked to a founder Contact can receive it.
    if (founderCompanies) c.shareCompanies = founderCompanies.filter(x => x['Contact']).map(x => ({ id: x.id, label: String(x['Name'] ?? x.id) })).sort(by);
    setLinkChoices(c); setLinksLoaded(true); setLinksLoading(false);
  }, [linksLoaded, linksLoading, isReviewer, viewerRole, isFounder]);

  function openAdd(defaults: Partial<TaskInput> = {}, userList = users) {
    setFormError('');
    // New items default to the person creating them; they can pick someone else.
    const me = userList.find(u => u.email.toLowerCase() === currentUser.email.toLowerCase())?.id ?? '';
    setForm({ mode: 'add', initial: emptyTaskInput({ assignedId: me, ...defaults }) });
    void loadLinks();
  }

  /** ?new=1&type=Meeting&link=deal:123&subject=… — "Add task" from another page. Runs once the data has loaded. */
  function openFromUrl(userList: CrmUserLite[]) {
    const p = new URLSearchParams(window.location.search);
    if (p.get('new') !== '1') return;
    const [kind, id] = (p.get('link') ?? '').split(':');
    const links: Partial<Record<LinkKind, string>> = LINK_KINDS.includes(kind as LinkKind) && id ? { [kind as LinkKind]: id } : {};
    const typ = p.get('type');
    openAdd({ type: typ && (ITEM_TYPES as readonly string[]).includes(typ) ? typ : 'Task', subject: p.get('subject') ?? '', links }, userList);
    for (const k of ['new', 'link', 'type', 'subject']) p.delete(k);
    setParams(p, { replace: true });
  }

  // First load, then act on ?new=1 (an "Add task" link from another page). Runs once on mount;
  // the loading flag is set synchronously, the same as every other data page here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load().then(openFromUrl); }, []);

  const views: TaskView[] = useMemo(() => [...tasks, ...deadlines].map(x => toView(x, viewer, access, now)).filter(v => v.perms.view), [tasks, deadlines, viewer, access, now]);

  // Founders: "mine" = their own items and their modules' deadlines; the middle tab = items investors shared with them.
  const scoped = useMemo(() => views.filter(v => {
    if (scope === 'all') return true;
    if (isFounder) return scope === 'mine' ? isFounderAuthored(v.task) || v.task.audience === AUDIENCE.external : v.task.audience === AUDIENCE.sharedWithFounder;
    return scope === 'mine' ? isMine(v.task, viewer.email) : isDelegated(v.task, viewer.email);
  }), [views, scope, viewer.email, isFounder]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped.filter(v => {
      const x = v.task;
      if (type && x.type !== type) return false;
      if (status && x.status !== status) return false;
      if (priority && x.priority !== priority) return false;
      if (assignee && (assignee === '__none' ? !!x.assignedId : x.assignedId !== assignee)) return false;
      if (onlyOverdue && v.status.state !== 'overdue') return false;
      // Closed items stay out of the calendar and list unless asked for (or the status filter picks one).
      if (!showDone && !status && isClosed(x) && mode === 'list') return false;
      if (!showDone && !status && x.status === 'Cancelled') return false;
      if (q && ![x.subject, x.description, x.location, x.assignedName, x.founderAssignee, x.ownerName, ...LINK_KINDS.map(k => x.links[k]?.name ?? '')]
        .some(s => s.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [scoped, query, type, status, priority, assignee, onlyOverdue, showDone, mode]);

  const summary = useMemo(() => {
    const weekEnd = addDays(startOfDay(now), 8);
    const weekStart = startOfWeek(now);
    const weekAgo = addDays(now, -7).getTime();
    let overdue = 0, today = 0, week = 0, meetings = 0, completed = 0;
    for (const v of scoped) {
      const s = v.status;
      if (s.state === 'overdue') overdue++;
      if (s.state === 'today') today++;
      if ((s.state === 'today' || s.state === 'upcoming') && s.occurrence && s.occurrence.start < weekEnd) week++;
      if ((v.task.type === 'Meeting' || v.task.type === 'Call') && s.occurrence && s.occurrence.start >= weekStart && s.occurrence.start < addDays(weekStart, 7) && v.task.status !== 'Cancelled') meetings++;
      if (v.task.status === COMPLETED && v.task.completedOn && new Date(v.task.completedOn).getTime() >= weekAgo) completed++;
    }
    return { overdue, today, week, meetings, completed };
  }, [scoped, now]);

  const selectedView = useMemo(() => {
    if (!selectedId) return null;
    const base = detailItem ?? tasks.find(x => x.id === selectedId);
    return base ? toView(base, viewer, access, now) : null;
  }, [selectedId, detailItem, tasks, viewer, access, now]);
  const missing = !!selectedId && !!detail && detail.id === selectedId && !detail.item && !detail.failed && !tasks.some(x => x.id === selectedId);

  function changeMode(m: ViewMode) { setMode(m); savePref(VIEW_KEY, m); }
  function changeScope(s: Scope) { setScope(s); savePref(SCOPE_KEY, s); }
  const open = (id: string) => {
    // A deadline from another module opens that module's page.
    const external = deadlines.find(d => d.id === id);
    if (external?.externalPath) { navigate(external.externalPath); return; }
    setDrawerNotice(null); const next = new URLSearchParams(params); next.set('item', id); setParams(next);
  };
  const close = () => { const next = new URLSearchParams(params); next.delete('item'); setParams(next); };

  const errorText = (err: unknown): string =>
    err instanceof TaskFieldFullError ? t.fieldFull
      : err instanceof NoFounderContactError ? t.noFounderContact
      : isTaskPermissionError(err) ? t.noPermission
        : err instanceof Error && err.message === 'RECURRING' ? t.recurringDrag
          : err instanceof Error && err.message ? err.message : t.actionFailed;

  function applyUpdated(updated: TaskItem) {
    setTasks(prev => prev.map(x => (x.id === updated.id ? updated : x)));
    if (detail?.id === updated.id) setDetail({ id: updated.id, item: updated, failed: false });
    alerts.refresh();
  }

  function flash(message: string, ok = true) {
    setNotice({ ok, message });
    window.setTimeout(() => setNotice(null), ok ? 3000 : 6000);
  }

  async function runDrawer(action: () => Promise<TaskItem | void>, success: string) {
    setBusy(true); setDrawerNotice(null);
    try {
      const r = await action();
      if (r) applyUpdated(r);
      setDrawerNotice({ ok: true, message: success });
      window.setTimeout(() => setDrawerNotice(n => (n?.ok ? null : n)), 2500);
    } catch (err) {
      setDrawerNotice({ ok: false, message: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  async function save(input: TaskInput) {
    if (!form) return;
    setSaving(true); setFormError('');
    const assigneeName = isFounder ? input.founderAssignee : users.find(u => u.id === input.assignedId)?.full_name ?? '';
    try {
      if (form.mode === 'add') {
        const id = await createTask(input, ctx, assigneeName);
        const created = await fetchTask(id);
        if (created) setTasks(prev => [created, ...prev]);
        setForm(null);
        alerts.refresh();
        flash(t.created);
        open(id);
      } else if (form.id) {
        const updated = await updateTask(form.id, input, ctx, { assignee: assigneeName });
        applyUpdated(updated);
        setForm(null);
        flash(t.saved);
      }
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleComplete(v: TaskView) {
    if (!v.perms.progress) return;
    const next = v.task.status === COMPLETED ? 'Not Started' : COMPLETED;
    try {
      applyUpdated(await setTaskStatus(v.task.id, next, ctx));
      flash(next === COMPLETED ? t.completedNotice : t.reopenedNotice);
    } catch (err) {
      flash(errorText(err), false);
    }
  }

  async function move(id: string, day: string) {
    const x = tasks.find(y => y.id === id);
    if (!x) return;
    const perms = taskPermissions(x, viewer, access);
    if (!perms.edit) { flash(t.noPermission, false); return; }
    if (isRecurring(x)) { flash(t.recurringDrag, false); return; }
    try {
      applyUpdated(await rescheduleTask(id, day, ctx));
      flash(t.movedTo.replace('{date}', new Date(`${day}T00:00:00`).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' })));
    } catch (err) {
      flash(errorText(err), false);
    }
  }

  function step(dir: -1 | 1) {
    setAnchor(mode === 'month' ? new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1)
      : addDays(anchor, dir * (mode === 'week' ? 7 : 1)));
  }

  const rangeTitle = (() => {
    if (mode === 'month') return anchor.toLocaleDateString(locale, { month: 'long', year: 'numeric' });
    if (mode === 'day') return anchor.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const s = startOfWeek(anchor); const e = addDays(s, 6);
    return `${s.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  })();

  function exportCsv() {
    const header = [t.colSubject, t.colType, t.colStatus, t.colPriority, t.colDue, t.colStart, t.colEnd, t.colAssignee, t.colOwner,
      t.colRepeats, t.colState, t.colLinks, t.colCompleted];
    const rows = visible.map(({ task: x, status: s }) => [
      x.subject, x.type, x.status, x.priority, [x.dueDate, x.dueTime].filter(Boolean).join(' '), x.startsAt, x.endsAt,
      x.assignedName, x.ownerName, x.repeats === 'None' ? '' : x.repeats, label(t.stateNames, s.state),
      LINK_KINDS.map(k => x.links[k] ? `${t.linkKinds[k]}: ${x.links[k]!.name}` : '').filter(Boolean).join('; '), x.completedOn,
    ]);
    const blob = new Blob(['﻿' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${t.exportFilename}-${dateKey(new Date())}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const filtersActive = !!(query || type || status || priority || assignee || showDone || onlyOverdue);
  const clearFilters = () => { setQuery(''); setType(''); setStatus(''); setPriority(''); setAssignee(''); setShowDone(false); setOnlyOverdue(false); };

  const tiles = [
    { key: 'overdue', label: t.sumOverdue, value: summary.overdue, icon: AlertTriangle, tint: 'bg-red-50 text-red-600', alert: summary.overdue > 0, on: onlyOverdue,
      onClick: () => { setOnlyOverdue(o => !o); changeMode('list'); } },
    { key: 'today', label: t.sumToday, value: summary.today, icon: Clock, tint: 'bg-amber-50 text-amber-600', on: false,
      onClick: () => { setAnchor(startOfDay(new Date())); changeMode('day'); } },
    { key: 'week', label: t.sumWeek, value: summary.week, icon: CalendarRange, tint: 'bg-indigo-50 text-indigo-600', on: false,
      onClick: () => { setAnchor(startOfDay(new Date())); changeMode('week'); } },
    { key: 'meetings', label: t.sumMeetings, value: summary.meetings, icon: Users, tint: 'bg-sky-50 text-sky-600', on: type === 'Meeting',
      onClick: () => { setType('Meeting'); setAnchor(startOfDay(new Date())); changeMode('week'); } },
    { key: 'completed', label: t.sumCompleted, value: summary.completed, icon: CheckCircle2, tint: 'bg-emerald-50 text-emerald-600', on: status === COMPLETED,
      onClick: () => { setStatus(COMPLETED); changeMode('list'); } },
  ];

  const modes: Array<[ViewMode, string, typeof List]> = [
    ['list', t.viewList, List], ['month', t.viewMonth, CalendarDays], ['week', t.viewWeek, CalendarRange], ['day', t.viewDay, CalendarCheck],
  ];
  const scopes = isFounder
    ? [['mine', t.scopeMineFounder], ['delegated', t.scopeShared], ['all', t.scopeAll]] as const
    : [['mine', t.scopeMine], ['delegated', t.scopeDelegated], ['all', t.scopeAll]] as const;

  const select = (aria: string, value: string, set: (v: string) => void, opts: Array<{ value: string; label: string }>) => (
    <label className="relative flex-1 min-w-[9rem]">
      <span className="sr-only">{aria}</span>
      <select value={value} onChange={e => set(e.target.value)}
        className={cn('w-full h-9 appearance-none rounded-xl border border-gray-200 bg-white pl-3.5 pr-9 text-sm outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100',
          value ? 'text-gray-900 font-medium' : 'text-gray-500')}>
        {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-gray-700" />
    </label>
  );

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
      {/* ── Heading row ───────────────────────────────────────────────────── */}
      <div className="relative z-20 flex flex-wrap items-center gap-3 mb-3 px-1">
        <div className="mr-auto min-w-0 flex-1 basis-72">
          <h1 className="text-xl font-bold tracking-tight text-gray-900">{t.title}</h1>
          <p className="text-xs text-gray-500 mt-0.5">{t.intro}</p>
        </div>
        <button type="button" onClick={exportCsv} disabled={visible.length === 0} className={CTA_SECONDARY}>
          <Download size={14} /> {t.exportCsv}
        </button>
        {canCreate && (
          <button type="button" onClick={() => openAdd(mode !== 'list' ? { dueDate: dateKey(anchor) } : {})} disabled={loading} className={CTA_PRIMARY}>
            <Plus size={15} /> {t.addItem}
          </button>
        )}
        <div className="hidden md:flex items-center gap-2 pl-1">
          <span className="w-px h-8 bg-gray-200 mr-1" aria-hidden />
          <HeaderActions />
        </div>
      </div>

      {/* ── Header card: views, filters, figures ──────────────────────────── */}
      <section className={cn(CARD, 'px-5 py-4 sm:px-6 mb-4')}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-white rounded-full ring-1 ring-gray-100 max-w-full overflow-x-auto" role="group" aria-label={t.viewLabel}>
            {modes.map(([m, text, Icon]) => (
              <button key={m} type="button" onClick={() => changeMode(m)} aria-pressed={mode === m}
                className={cn('inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-all',
                  mode === m ? 'bg-gray-900 text-white shadow-sm' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50')}>
                <Icon size={14} className={mode === m ? 'text-teal-300' : 'text-gray-400'} /> <span className="hidden sm:inline">{text}</span>
              </button>
            ))}
          </div>
          <div className="inline-flex items-center rounded-full ring-1 ring-gray-200 p-0.5 max-w-full overflow-x-auto" role="group" aria-label={t.scopeLabel}>
            {scopes.map(([sc, text]) => (
              <button key={sc} type="button" onClick={() => changeScope(sc)} aria-pressed={scope === sc}
                className={cn('px-3 h-8 rounded-full text-xs font-semibold whitespace-nowrap transition-colors',
                  scope === sc ? 'bg-gray-100 text-gray-900' : 'text-gray-500 hover:text-gray-900')}>
                {text}
              </button>
            ))}
          </div>
          {mode !== 'list' && (
            <div className="flex items-center gap-2 ml-auto">
              <h2 className="text-sm font-bold text-gray-900 whitespace-nowrap">{rangeTitle}</h2>
              <div className="inline-flex items-center rounded-full ring-1 ring-gray-300">
                <button type="button" onClick={() => step(-1)} aria-label={t.previous} className="w-9 h-9 flex items-center justify-center text-gray-600 hover:text-gray-900"><ChevronLeft size={16} /></button>
                <button type="button" onClick={() => setAnchor(startOfDay(new Date()))} className="h-9 px-3 text-xs font-semibold text-gray-800 border-x border-gray-200 hover:bg-gray-50">{t.today}</button>
                <button type="button" onClick={() => step(1)} aria-label={t.next} className="w-9 h-9 flex items-center justify-center text-gray-600 hover:text-gray-900"><ChevronRight size={16} /></button>
              </div>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="relative flex-[1.4] min-w-[12rem]">
            <span className="sr-only">{t.searchPlaceholder}</span>
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.searchPlaceholder}
              className="w-full h-9 rounded-xl border border-gray-200 bg-white pl-9 pr-3.5 text-sm text-gray-900 placeholder:text-gray-500 outline-none hover:border-gray-300 focus:border-gray-400 focus:ring-2 focus:ring-gray-100" />
          </label>
          {select(t.fType, type, setType, [{ value: '', label: t.allTypes }, ...ITEM_TYPES.map(v => ({ value: v, label: label(t.types, v) }))])}
          {select(t.fStatus, status, setStatus, [{ value: '', label: t.allStatuses }, ...STATUSES.map(v => ({ value: v, label: label(t.statuses, v) }))])}
          {select(t.fPriority, priority, setPriority, [{ value: '', label: t.allPriorities }, ...PRIORITIES.map(v => ({ value: v, label: label(t.priorities, v) }))])}
          {!isFounder && select(t.fAssignee, assignee, setAssignee, [{ value: '', label: t.allAssignees }, { value: '__none', label: t.fUnassigned }, ...users.map(u => ({ value: u.id, label: u.full_name }))])}
          <label className="inline-flex items-center gap-2 h-9 px-3 rounded-xl border border-gray-200 bg-white text-sm text-gray-600 whitespace-nowrap cursor-pointer hover:border-gray-300">
            <input type="checkbox" className="rounded border-gray-300" checked={showDone} onChange={e => setShowDone(e.target.checked)} />
            {t.showDone}
          </label>
        </div>
        {(filtersActive || onlyOverdue) && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {onlyOverdue && (
              <span className="inline-flex items-center gap-1 text-xs font-medium bg-red-50 text-red-700 ring-1 ring-red-100 rounded-full pl-2.5 pr-1 py-0.5">
                {t.onlyOverdue}
                <button type="button" onClick={() => setOnlyOverdue(false)} aria-label={t.clearFilters} className="p-0.5 rounded-full hover:bg-red-100"><X size={11} /></button>
              </span>
            )}
            {filtersActive && <button type="button" onClick={clearFilters} className="text-xs font-medium text-indigo-600 hover:underline">{t.clearFilters}</button>}
          </div>
        )}

        {!loading && !error && (
          <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {tiles.map((c, i) => (
              <button key={c.key} type="button" onClick={c.onClick} aria-pressed={c.on}
                role={c.key === 'overdue' && c.alert ? 'alert' : undefined}
                className={cn('rounded-2xl px-3.5 py-2.5 flex items-center gap-3 min-w-0 text-left transition-all',
                  c.alert ? 'bg-red-50 ring-1 ring-red-200 hover:ring-red-300'
                    : c.on ? 'bg-white ring-2 ring-gray-900' : cn(tileTone(i), 'hover:brightness-[0.98]'))}>
                <span className={cn('hidden sm:flex w-8 h-8 rounded-xl items-center justify-center flex-shrink-0', c.alert ? 'bg-white text-red-600' : c.tint)}><c.icon size={15} /></span>
                <span className="min-w-0">
                  <span className={cn('block text-xl font-bold tabular-nums leading-none', c.alert ? 'text-red-700' : c.value ? 'text-gray-900' : 'text-gray-300')}>{c.value}</span>
                  <span className={cn('block text-[11px] leading-tight mt-1', c.alert ? 'text-red-600 font-medium' : 'text-gray-500')}>
                    {c.alert && !c.on ? t.showOverdue : c.label}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {isFounder && !loading && !error && (
        <p className="flex items-start gap-2 text-xs text-gray-500 mb-4 px-1"><Lock size={12} className="mt-0.5 shrink-0" />{t.founderPrivacyNote}</p>
      )}
      {!loading && !error && access.canEdit === false && (
        <p role="status" className="flex items-center gap-2 text-xs text-gray-500 mb-4 px-1"><Lock size={12} /> {t.readOnlyNote}</p>
      )}
      {notice && (
        <p role={notice.ok ? 'status' : 'alert'} className={cn('text-xs rounded-xl px-3 py-2 mb-4', notice.ok ? 'text-emerald-700 bg-emerald-50' : 'text-red-700 bg-red-50')}>
          {notice.message}
        </p>
      )}

      {loading && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem] gap-4" aria-busy="true" aria-label={t.loading}>
          <div className={cn(CARD, 'h-[28rem] animate-pulse')} />
          <div className="hidden xl:block space-y-4"><div className={cn(CARD, 'h-72 animate-pulse')} /><div className={cn(CARD, 'h-48 animate-pulse')} /></div>
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="bg-red-50 border border-red-100 rounded-3xl p-6 text-center">
          <AlertCircle size={20} className="text-red-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-red-700">{t.loadFailed}</p>
          <p className="text-xs text-red-500 mt-1 break-words">{error}</p>
          <button onClick={() => void load()} className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-red-600 bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded-full">
            <RefreshCw size={12} /> {t.retry}
          </button>
        </div>
      )}

      {!loading && !error && (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem] gap-4 items-start">
          <div className="min-w-0">
            {tasks.length === 0 && deadlines.length === 0 ? (
              <div className={cn(CARD, 'text-center py-16 px-6')}>
                <span className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-500 inline-flex items-center justify-center mb-3"><CalendarCheck size={22} /></span>
                <p className="text-sm font-semibold text-gray-800 mb-1">{t.emptyTitle}</p>
                <p className="text-xs text-gray-500 mb-4">{t.emptyDesc}</p>
                {canCreate && <button type="button" onClick={() => openAdd()} className={CTA_PRIMARY}><Plus size={14} /> {t.addItem}</button>}
              </div>
            ) : mode === 'list' ? (
              visible.length === 0
                ? <p className={cn(CARD, 'text-sm text-gray-500 text-center py-12')}>{scoped.length === 0 ? t.noneInScope : t.noMatches}</p>
                : <TaskList views={visible} t={t} locale={locale} now={now} onOpen={open} onToggleComplete={v => void toggleComplete(v)} />
            ) : (
              <>
                <TaskCalendar mode={mode} anchor={anchor} views={visible} t={t} locale={locale} now={now} canCreate={canCreate}
                  onOpen={open}
                  onCreate={(day, hour) => openAdd({ dueDate: day, dueTime: hour === undefined ? '' : `${String(hour).padStart(2, '0')}:00` })}
                  onMove={(id, day) => void move(id, day)}
                  onShowDay={d => { setAnchor(startOfDay(d)); changeMode('day'); }} />
                <p className="mt-2 px-1 hidden md:block text-[11px] text-gray-400">{t.calendarHint}</p>
              </>
            )}
          </div>
          <aside className="min-w-0">
            <TaskSideRail views={scoped} month={railMonth} anchor={anchor} now={now} t={t} locale={locale} activeType={type}
              onMonth={setRailMonth}
              onPickDay={d => { setAnchor(startOfDay(d)); changeMode('day'); }}
              onOpen={open}
              onType={setType} />
          </aside>
        </div>
      )}

      {missing && (
        <p role="alert" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2 shadow">
          {t.notFound} <button onClick={close} className="underline ml-1">{t.close}</button>
        </p>
      )}

      {selectedView && (
        <TaskDrawer key={selectedView.task.id} view={selectedView} detailLoading={detailLoading} busy={busy}
          notice={drawerNotice ?? (detail?.id === selectedId && detail.failed ? { ok: false, message: t.detailFailed } : null)} isReviewer={isReviewer} isFounder={isFounder} t={t} locale={locale}
          actions={{
            onClose: close,
            onEdit: () => { setFormError(''); setForm({ mode: 'edit', id: selectedView.task.id, initial: inputFromTask(selectedView.task) }); void loadLinks(); },
            onDelete: () => {
              const id = selectedView.task.id;
              setBusy(true);
              deleteTask(id, ctx)
                .then(() => { setTasks(prev => prev.filter(x => x.id !== id)); close(); flash(t.deleted); alerts.refresh(); })
                .catch(err => setDrawerNotice({ ok: false, message: errorText(err) }))
                .finally(() => setBusy(false));
            },
            onStatus: s => void runDrawer(() => setTaskStatus(selectedView.task.id, s, ctx), t.statusSaved),
            onOccurrence: (key: string, st: OccurrenceMark['status'] | null) => void runDrawer(() => markOccurrence(selectedView.task.id, key, st, ctx), t.saved),
            onChecklist: (items: ChecklistItem[]) => void runDrawer(() => saveChecklist(selectedView.task.id, items, ctx), t.saved),
            onComment: (text: string) => void runDrawer(() => addComment(selectedView.task.id, text, ctx), t.commentPosted),
          }} />
      )}

      {form && (
        <TaskFormModal mode={form.mode} initial={form.initial} users={users} linkChoices={linkChoices} role={isFounder ? 'Founder' : 'Investor'} investorContacts={investorContacts}
          linksLoading={linksLoading} saving={saving} error={formError} t={t}
          onSave={input => void save(input)} onClose={() => { if (!saving) setForm(null); }} />
      )}
    </div>
  );
}

// Investors, reviewers and founders. A founder reads and writes through their portal token and
// only ever receives their own items and the ones investors shared with them (see crmTasksCalendar.ts).
export default function TasksCalendar() {
  const { isInvestor, isFounder } = useAuth();
  if (!isInvestor && !isFounder) return <Navigate to="/" replace />;
  return <TasksCalendarPage />;
}
