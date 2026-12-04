/**
 * Read-only deadlines from a founder's other modules, shown in their Tasks &
 * Calendar alongside their own items: information/follow-up request due dates
 * (Investor Relations), milestone target dates, round target close dates
 * (Fundraising) and finance report periods that are due (Finance Updates).
 *
 * Nothing is copied into CRM — each one is built on the fly as a TaskItem with
 * audience `External`, which taskPermissions makes view-only; opening one goes
 * to the page it came from (`externalPath`). Every source is read with the
 * founder's own portal token and filtered to their company, and a source that
 * fails to load is simply left out.
 */
import { AUDIENCE } from '../lib/tasksCalendar';
import { isClosed as relationClosed, isRequest } from '../lib/investorRelations';
import { isClosed as milestoneClosed } from '../lib/milestones';
import { isOpen as roundOpen } from '../lib/fundraising';
import { STATUS as FIN, isFrequency, periodLabel, reportingStatus, type Frequency } from '../lib/financeReports';
import { fetchFounderItems } from './crmInvestorRelations';
import { fetchFounderMilestones } from './crmMilestones';
import { fetchMyRounds } from './crmFundraising';
import { fetchReportsForFounder } from './crmFinanceReports';
import type { TaskItem } from './crmTasksCalendar';

function deadline(id: string, subject: string, dueDate: string, done: boolean, description: string, path: string): TaskItem {
  return {
    id: `ext:${id}`, subject, type: 'Deadline', status: done ? 'Completed' : 'Not Started', priority: 'Medium',
    dueDate, dueTime: '', startsAt: '', endsAt: '', repeats: 'None', repeatEvery: null, repeatOn: '', repeatUntil: '',
    reminderMinutes: null, occurrenceLog: [], description, location: '', meetingLink: '', assignedId: '', assignedName: '',
    assignedEmail: '', ownerId: '', ownerName: '', ownerEmail: '', createdByName: '', createdByEmail: '', completedOn: '',
    completedBy: '', attendees: [], checklist: [], comments: [], history: [], links: {}, createdTime: '', modifiedTime: '',
    audience: AUDIENCE.external, authorName: '', authorEmail: '', founderAssignee: '', founderCompanyId: '', founderCompanyName: '', assigneeKind: '',
    externalPath: path,
  };
}

export interface DeadlineLabels { request: string; milestone: string; roundClose: string; financeDue: string }

export async function fetchFounderDeadlines(founderCompanyId: string, labels: DeadlineLabels, locale: string, today: string): Promise<TaskItem[]> {
  const out: TaskItem[] = [];
  const [relations, milestones, rounds, reports] = await Promise.all([
    fetchFounderItems(founderCompanyId).catch(() => []),
    fetchFounderMilestones(founderCompanyId).catch(() => []),
    fetchMyRounds().catch(() => []),
    fetchReportsForFounder().catch(() => []),
  ]);
  for (const r of relations) {
    if (isRequest(r) && r.dueDate) out.push(deadline(`ir:${r.id}`, `${labels.request}: ${r.subject}`, r.dueDate, relationClosed(r), r.body, '/investor-relations'));
  }
  for (const m of milestones) {
    if (m.targetDate && m.status !== 'Cancelled') out.push(deadline(`ms:${m.id}`, `${labels.milestone}: ${m.title}`, m.targetDate, milestoneClosed(m), m.description, '/milestones'));
  }
  for (const r of rounds) {
    if (r.founderCompanyId === founderCompanyId && r.targetCloseDate && r.status !== 'Cancelled') {
      out.push(deadline(`fr:${r.id}`, `${labels.roundClose}: ${r.name}`, r.targetCloseDate, !roundOpen(r), '', '/fundraising'));
    }
  }
  // Finance: in the frequency the founder last reported in, the periods that ended unreported and the one running now.
  const mine = reports.filter(r => r.founderCompanyId === founderCompanyId);
  const newest = [...mine].sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime))[0];
  if (newest && isFrequency(newest.frequency)) {
    const f = newest.frequency as Frequency;
    for (const p of reportingStatus(f, mine, today, 4)) {
      if (p.state === 'overdue' || p.state === 'inProgress') {
        out.push(deadline(`fin:${f}:${p.year}:${p.number}`, `${labels.financeDue}: ${periodLabel(f, p.year, p.number, locale)}`, p.end, false, '', '/finance-updates'));
      } else if (p.report && p.report.status !== FIN.draft && p.end >= today) {
        out.push(deadline(`fin:${f}:${p.year}:${p.number}`, `${labels.financeDue}: ${periodLabel(f, p.year, p.number, locale)}`, p.end, true, '', '/finance-updates'));
      }
    }
  }
  return out;
}
