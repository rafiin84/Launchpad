/**
 * Overdue alerts and in-app reminders for Tasks & Calendar.
 *
 * For a signed-in CRM user (investor or reviewer — never a founder, whose portal
 * token can't reach the module), this polls the user's items every 5 minutes
 * (and when the tab regains focus) and exposes how many of *their* items are
 * overdue, which the sidebar shows as a badge. Every 30 s it checks whether a
 * reminder time has passed since the last check and shows a pop-up.
 *
 * In-app only — there is no browser/OS push in this app. A reminder fires only
 * while the app is open; one that passed while it was closed is shown once on
 * the next load if it is under 12 hours old. Which reminders were already shown
 * is a per-browser convenience in localStorage.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlarmClock, X } from 'lucide-react';
import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';
import { fetchTasks, type TaskItem } from '../services/crmTasksCalendar';
import { remindersBetween, taskStatus } from '../lib/tasksCalendar';
import { isMine } from '../components/tasks/taskView';

interface TaskAlertsValue {
  /** Overdue items that are mine (assigned to me, or mine and unassigned). null until loaded. */
  overdueCount: number | null;
  dueTodayCount: number | null;
  refresh: () => void;
}

const TaskAlertsContext = createContext<TaskAlertsValue>({ overdueCount: null, dueTodayCount: null, refresh: () => {} });

const POLL_MS = 5 * 60 * 1000;
const TICK_MS = 30 * 1000;
const CATCH_UP_MS = 12 * 60 * 60 * 1000;
const SHOWN_KEY = 'lp_task_reminders_shown';

interface Toast { key: string; taskId: string; subject: string; when: Date; type: string }

function loadShown(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(SHOWN_KEY) || '[]') as string[]); } catch { return new Set(); }
}
function saveShown(s: Set<string>) {
  try { localStorage.setItem(SHOWN_KEY, JSON.stringify([...s].slice(-300))); } catch { /* convenience only */ }
}

export function TaskAlertsProvider({ children }: { children: ReactNode }) {
  const { isInvestor, isFounder, isLoggedIn, currentUser } = useAuth();
  const { t: all, language } = useLanguage();
  const t = all.tasks;
  const locale = language === 'ja' ? 'ja-JP' : 'en-US';
  const navigate = useNavigate();
  const enabled = isLoggedIn && (isInvestor || isFounder);
  const email = currentUser.email;

  const [tasks, setTasks] = useState<TaskItem[] | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  /** null until the first check, which then looks back CATCH_UP_MS. */
  const lastCheck = useRef<number | null>(null);
  const shown = useRef<Set<string>>(loadShown());

  const refresh = useCallback(() => {
    if (!enabled) return;
    fetchTasks().then(setTasks).catch(() => { /* the badge just stays as it was */ });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    refresh();
    const id = window.setInterval(refresh, POLL_MS);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => { window.clearInterval(id); window.removeEventListener('focus', onFocus); };
  }, [enabled, refresh]);

  // Signed out: whatever was loaded before no longer counts.
  const loaded = enabled ? tasks : null;
  // A founder only ever receives their own items and ones shared with them, so all of them are "theirs".
  const mine = useMemo(() => (loaded ?? []).filter(x => isFounder || isMine(x, email)), [loaded, email, isFounder]);

  useEffect(() => {
    if (!loaded) return;
    const check = () => {
      const now = new Date();
      const from = new Date(lastCheck.current ?? now.getTime() - CATCH_UP_MS);
      lastCheck.current = now.getTime();
      const fresh: Toast[] = [];
      for (const task of mine) {
        for (const r of remindersBetween(task, from, now)) {
          const key = `${task.id}:${r.occurrence.key}:${r.remindAt.getTime()}`;
          if (shown.current.has(key)) continue;
          shown.current.add(key);
          fresh.push({ key, taskId: task.id, subject: task.subject, when: r.occurrence.start, type: task.type });
        }
      }
      if (fresh.length) {
        saveShown(shown.current);
        setToasts(prev => [...prev, ...fresh].slice(-4));
      }
    };
    check();
    const id = window.setInterval(check, TICK_MS);
    return () => window.clearInterval(id);
  }, [loaded, mine]);

  const counts = useMemo(() => {
    if (!loaded) return { overdue: null, today: null };
    const now = new Date();
    let overdue = 0, today = 0;
    for (const x of mine) {
      const s = taskStatus(x, now).state;
      if (s === 'overdue') overdue++;
      else if (s === 'today') today++;
    }
    return { overdue, today };
  }, [loaded, mine]);

  const value = useMemo<TaskAlertsValue>(() => ({ overdueCount: counts.overdue, dueTodayCount: counts.today, refresh }), [counts, refresh]);

  return (
    <TaskAlertsContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 flex flex-col gap-2 w-[min(22rem,calc(100vw-2rem))]" aria-live="polite">
          {toasts.map(x => (
            <div key={x.key} role="status" className="bg-white border border-amber-100 shadow-lg rounded-2xl p-3 flex gap-3">
              <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0"><AlarmClock size={17} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-amber-700">{t.reminderTitle}</p>
                <p className="text-sm font-semibold text-gray-900 truncate">{x.subject || t.untitled}</p>
                <p className="text-[11px] text-gray-500">
                  {x.when.toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                </p>
                <button onClick={() => { setToasts(prev => prev.filter(y => y.key !== x.key)); navigate(`/tasks?item=${x.taskId}`); }}
                  className="text-xs font-medium text-indigo-600 hover:underline mt-1">{t.open}</button>
              </div>
              <button onClick={() => setToasts(prev => prev.filter(y => y.key !== x.key))} aria-label={t.dismiss}
                className="self-start p-1 rounded-full text-gray-400 hover:bg-gray-100"><X size={14} /></button>
            </div>
          ))}
        </div>
      )}
    </TaskAlertsContext.Provider>
  );
}

export function useTaskAlerts(): TaskAlertsValue {
  return useContext(TaskAlertsContext);
}
