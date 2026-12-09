import { useMemo, useState } from 'react';
import { CheckCircle2, Columns3, Download, GanttChart, List, MessageCircleQuestion, TrendingUp, TriangleAlert, Clock } from 'lucide-react';
import { Button } from '../ui/Button';
import { CATEGORIES, STATUSES, byQuarter, isOverdue, openFollowUps, shownProgress, sortMilestones, summarize, type Milestone, type Role } from '../../lib/milestones';
import { formatDate, toCsv } from '../../lib/portfolioFormat';
import { cn } from '../../lib/cn';
import { MilestoneCard } from './milestonesUi';
import { catLabel, categoryMeta, reviewLabel, statusLabel, type MsText } from './milestonesFormat';

type View = 'roadmap' | 'board' | 'list';
const VIEW_KEY = 'lp_milestones_view';
const loadView = (): View => { try { const v = localStorage.getItem(VIEW_KEY); return v === 'board' || v === 'list' ? v : 'roadmap'; } catch { return 'roadmap'; } };

/** The stats strip, category filter and the three views (roadmap by quarter, board by status, list). Shared by both sides. */
export default function MilestonesWorkspace({ milestones, role, t, locale, today, onOpen, toolbar }: {
  milestones: Milestone[]; role: Role; t: MsText; locale: string; today: string; onOpen: (m: Milestone) => void; toolbar?: React.ReactNode;
}) {
  const [view, setView] = useState<View>(loadView);
  const [category, setCategory] = useState('');
  const pickView = (v: View) => { setView(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* per-browser only */ } };

  const visible = useMemo(() => sortMilestones(milestones.filter(m => !category || m.category === category)), [milestones, category]);
  const s = useMemo(() => summarize(milestones, today), [milestones, today]);
  const followUps = milestones.reduce((a, m) => a + openFollowUps(m), 0);
  const usedCategories = CATEGORIES.filter(c => milestones.some(m => m.category === c));

  function exportCsv() {
    const header = ['Title', 'Category', 'Status', 'Progress %', 'Priority', 'Start', 'Target', 'Completed', 'Metric', 'Current', 'Target value', 'Owner', 'Review'];
    const rows = visible.map(m => [m.title, catLabel(t, m.category), statusLabel(t, m.status), shownProgress(m), m.priority, m.startDate, m.targetDate, m.completedDate, m.metricName, m.currentValue, m.targetValue, m.owner, reviewLabel(t, m.reviewStatus)]);
    const blob = new Blob(['﻿' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${t.csvFile}-${today}.csv`; a.click(); URL.revokeObjectURL(url);
  }

  const stat = (icon: typeof Clock, tone: string, label: string, value: number, highlight = false) => {
    const Icon = icon;
    return (
      <div className={cn('rounded-2xl border px-3.5 py-3', highlight && value > 0 ? 'border-rose-100 bg-rose-50/50' : 'border-gray-100 bg-white')}>
        <div className="flex items-center gap-2"><span className={cn('w-7 h-7 rounded-xl flex items-center justify-center', tone)}><Icon size={13} /></span><p className="text-[11px] text-gray-500">{label}</p></div>
        <p className="mt-1.5 text-xl font-bold text-gray-900 tabular-nums">{value}</p>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
        {stat(CheckCircle2, 'bg-emerald-100 text-emerald-600', t.statCompleted, s.completed)}
        {stat(TrendingUp, 'bg-indigo-100 text-indigo-600', t.statOnTrack, s.onTrack)}
        {stat(TriangleAlert, 'bg-amber-100 text-amber-700', t.statAtRisk, s.atRisk)}
        {stat(Clock, 'bg-rose-100 text-rose-600', t.statOverdue, s.overdue, true)}
        {stat(MessageCircleQuestion, 'bg-sky-100 text-sky-600', t.statFollowUps, followUps, role === 'Founder')}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5 overflow-x-auto max-w-full">
          <button type="button" onClick={() => setCategory('')} className={cn('px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap', !category ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:border-gray-300')}>{t.filterAll}</button>
          {usedCategories.map(c => {
            const meta = categoryMeta(c);
            return (
              <button key={c} type="button" onClick={() => setCategory(category === c ? '' : c)}
                className={cn('inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap', category === c ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:border-gray-300')}>
                <meta.icon size={11} />{catLabel(t, c)}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          {toolbar}
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={visible.length === 0}><Download size={12} className="mr-1.5" />{t.exportCsv}</Button>
          <div className="inline-flex p-1 bg-gray-100/80 rounded-full" role="tablist">
            {([['roadmap', t.viewRoadmap, GanttChart], ['board', t.viewBoard, Columns3], ['list', t.viewList, List]] as const).map(([id, label, Icon]) => (
              <button key={id} role="tab" aria-selected={view === id} onClick={() => pickView(id)} title={label}
                className={cn('inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium', view === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800')}><Icon size={13} /><span className="hidden sm:inline">{label}</span></button>
            ))}
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-10 bg-white border border-gray-100 rounded-3xl">{t.empty}</p>
      ) : view === 'roadmap' ? (
        <div className="overflow-x-auto pb-2 -mx-1 px-1">
          <div className="flex gap-3 min-w-max">
            {byQuarter(visible).map(lane => {
              const current = lane.year === Number(today.slice(0, 4)) && lane.quarter === Math.ceil(Number(today.slice(5, 7)) / 3);
              return (
                <section key={lane.key} className={cn('w-72 shrink-0 rounded-3xl p-3', current ? 'bg-indigo-50/70 ring-1 ring-indigo-100' : 'bg-gray-50/80')}>
                  <header className="flex items-center justify-between px-1 mb-2.5">
                    <h3 className={cn('text-sm font-bold', current ? 'text-indigo-700' : 'text-gray-800')}>{lane.key === 'none' ? t.noDate : t.quarter.replace('{q}', String(lane.quarter)).replace('{year}', String(lane.year))}</h3>
                    <span className="text-[11px] text-gray-400">{lane.items.filter(m => m.status === 'Completed').length}/{lane.items.length}</span>
                  </header>
                  <div className="space-y-2">{lane.items.map(m => <MilestoneCard key={m.id} m={m} t={t} locale={locale} today={today} onOpen={() => onOpen(m)} compact />)}</div>
                </section>
              );
            })}
          </div>
        </div>
      ) : view === 'board' ? (
        <div className="overflow-x-auto pb-2 -mx-1 px-1">
          <div className="grid grid-cols-6 gap-3 min-w-[78rem]">
            {STATUSES.map(st => {
              const items = visible.filter(m => m.status === st);
              return (
                <section key={st} className="rounded-3xl bg-gray-50/80 p-3">
                  <header className="flex items-center justify-between px-1 mb-2.5"><h3 className="text-xs font-bold text-gray-800">{statusLabel(t, st)}</h3><span className="text-[11px] text-gray-400">{items.length}</span></header>
                  <div className="space-y-2">{items.map(m => <MilestoneCard key={m.id} m={m} t={t} locale={locale} today={today} onOpen={() => onOpen(m)} compact />)}</div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <ul className="bg-white border border-gray-100 rounded-3xl divide-y divide-gray-50 overflow-hidden">
          {visible.map(m => {
            const meta = categoryMeta(m.category);
            const p = shownProgress(m);
            return (
              <li key={m.id}>
                <button type="button" onClick={() => onOpen(m)} className="w-full text-left flex flex-wrap md:flex-nowrap items-center gap-3 px-4 py-3 hover:bg-gray-50">
                  <span className={cn('w-8 h-8 rounded-xl flex items-center justify-center shrink-0', meta.tile)}><meta.icon size={14} /></span>
                  <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-900 truncate">{m.title}</p><p className="text-[11px] text-gray-400">{catLabel(t, m.category)}{m.owner ? ` · ${m.owner}` : ''}</p></div>
                  <span className={cn('text-xs w-28', isOverdue(m, today) ? 'text-rose-600 font-semibold' : 'text-gray-500')}>{m.targetDate ? formatDate(m.targetDate, locale) : '—'}</span>
                  <div className="w-36 flex items-center gap-2"><div className="flex-1 h-1.5 rounded-full bg-gray-100 overflow-hidden"><span className={cn('block h-full rounded-full', meta.bar)} style={{ width: `${p ?? 0}%` }} /></div><span className="text-[11px] font-semibold tabular-nums w-9 text-right">{p === null ? '—' : `${p}%`}</span></div>
                  <span className="w-28 text-right text-[11px] text-gray-600">{statusLabel(t, m.status)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
