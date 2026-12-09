import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Pencil, ShieldAlert } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { cn } from '../../lib/cn';
import {
  OUTCOMES, VOTE_OPTIONS, eligibleVoters, isRecused, resolutionErrors, sameEmail, suggestedOutcome, tallyVotes,
  type AgendaItem, type CommitteeMember, type HistoryEntry, type InvestmentMemo, type Outcome, type VoteOption,
} from '../../lib/investmentCommittee';
import { formatAmountFull } from '../../lib/investmentCalc';
import { Notice } from '../dealflow/dealUi';
import { label } from '../dealflow/dealHelpers';
import { ConfidentialBadge, OutcomeBadge, Restricted, Section, VoteBadge, type ICText } from './icUi';
import { VOTE_STYLE, formatDateTime } from './icHelpers';

type Result = Promise<string | null>;
type NoticeState = { ok: boolean; message: string } | null;

export default function AgendaItemDetail({
  item, memo, members, quorumMet, rule, history, canEdit, canAmend, restricted, viewerEmail, currencies, t, locale,
  onEdit, onSaveMemo, onConflict, onVote, onResolve, onAmend,
}: {
  item: AgendaItem;
  memo: InvestmentMemo;
  members: CommitteeMember[];
  quorumMet: boolean;
  rule: string;
  history: HistoryEntry[];
  /** Edit access AND the meeting is not finalized. */
  canEdit: boolean;
  canAmend: boolean;
  /** Confidential and the viewer is not on this meeting's committee. */
  restricted: boolean;
  viewerEmail: string;
  currencies: string[];
  t: ICText;
  locale: string;
  onEdit: () => void;
  onSaveMemo: (memo: InvestmentMemo) => Result;
  onConflict: (c: { memberEmail: string; nature: string; recused: boolean }) => Result;
  onVote: (v: { memberEmail: string; vote: VoteOption; rationale: string; conditions: string }) => Result;
  onResolve: (r: { outcome: Outcome; rationale: string; conditions: string }) => Result;
  onAmend: (text: string) => Result;
}) {
  const decided = !!item.resolution;
  const editable = canEdit && !decided;
  const eligible = eligibleVoters(item, members);
  const tally = tallyVotes(item, members);
  const suggested = suggestedOutcome(tally, rule);
  const setAside = item.votes.filter(v => !eligible.some(m => sameEmail(m.email, v.memberEmail))).length;
  const amendments = history.filter(h => h.type === 'amendment' && h.itemId === item.id);

  // Memo
  const [memoDraft, setMemoDraft] = useState<InvestmentMemo>(memo);
  const [memoEditing, setMemoEditing] = useState(false);
  // Conflicts
  const [cf, setCf] = useState({ memberEmail: '', nature: '', recused: true });
  // Votes — default to the signed-in member when they may vote.
  const me = eligible.find(m => sameEmail(m.email, viewerEmail));
  const [vote, setVote] = useState<{ memberEmail: string; vote: VoteOption | ''; rationale: string; conditions: string }>({ memberEmail: me?.email ?? '', vote: '', rationale: '', conditions: '' });
  // Resolution
  const [res, setRes] = useState<{ outcome: Outcome | ''; rationale: string; conditions: string }>({ outcome: '', rationale: '', conditions: '' });
  const [amend, setAmend] = useState('');
  const [busy, setBusy] = useState('');
  const [notices, setNotices] = useState<Record<string, NoticeState>>({});

  async function run(key: string, fn: () => Result, ok: string, after?: () => void) {
    setBusy(key); setNotices(p => ({ ...p, [key]: null }));
    const err = await fn();
    setBusy('');
    setNotices(p => ({ ...p, [key]: err ? { ok: false, message: err } : { ok: true, message: ok } }));
    if (!err) after?.();
  }

  const chosenOutcome = (res.outcome || suggested || '') as Outcome | '';
  const resProblems = chosenOutcome ? resolutionErrors(item, chosenOutcome, res.rationale, res.conditions, quorumMet) : [];
  const resProblemText = resProblems.map(p => (p === 'rationale' ? t.errRationale : p === 'conditions' ? t.errConditions : p === 'quorum' ? t.errQuorum : t.errDecided));
  const castTotal = VOTE_OPTIONS.reduce((a, o) => a + tally[o], 0);

  return (
    <div className="space-y-4">
      <section className="bg-white border border-gray-100 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-gray-900">{item.title}</h2>
              <OutcomeBadge outcome={item.resolution?.outcome ?? null} t={t} />
              {item.confidential && <ConfidentialBadge t={t} />}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {[item.presenter && `${t.fPresenter}: ${item.presenter}`, item.durationMins !== null && `${item.durationMins} min`].filter(Boolean).join(' · ') || '—'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {item.dealId && (
              <Link to={`/deal-flow/${item.dealId}`} className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
                {item.dealName || t.openDeal} <ExternalLink size={11} />
              </Link>
            )}
            {editable && <Button variant="outline" size="sm" onClick={onEdit}><Pencil size={12} className="mr-1" /> {t.editItem}</Button>}
          </div>
        </div>
      </section>

      {restricted ? <Restricted t={t} /> : (
        <>
          <Section title={t.memo} action={editable && !memoEditing ? <Button variant="outline" size="sm" onClick={() => { setMemoDraft(memo); setMemoEditing(true); }}><Pencil size={12} className="mr-1" /> {t.edit}</Button> : undefined}>
            {memoEditing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2"><Textarea label={t.memoSummary} rows={3} value={memoDraft.summary} onChange={e => setMemoDraft(p => ({ ...p, summary: e.target.value }))} /></div>
                <Textarea label={t.memoThesis} rows={4} value={memoDraft.thesis} onChange={e => setMemoDraft(p => ({ ...p, thesis: e.target.value }))} />
                <Textarea label={t.memoRisks} rows={4} value={memoDraft.risks} onChange={e => setMemoDraft(p => ({ ...p, risks: e.target.value }))} />
                <Input label={t.memoAmount} type="number" min="0" step="any" value={memoDraft.proposedAmount ?? ''}
                  onChange={e => setMemoDraft(p => ({ ...p, proposedAmount: e.target.value === '' ? null : Number(e.target.value) }))} />
                <Select label={t.memoCurrency} value={memoDraft.currency} onChange={e => setMemoDraft(p => ({ ...p, currency: e.target.value }))}
                  options={currencies.map(c => ({ value: c, label: c }))} />
                <div className="sm:col-span-2"><Textarea label={t.memoTerms} rows={2} value={memoDraft.terms} onChange={e => setMemoDraft(p => ({ ...p, terms: e.target.value }))} /></div>
                <div className="sm:col-span-2"><Textarea label={t.memoRecommendation} rows={2} value={memoDraft.recommendation} onChange={e => setMemoDraft(p => ({ ...p, recommendation: e.target.value }))} /></div>
                <div className="sm:col-span-2 flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setMemoEditing(false)} disabled={busy === 'memo'}>{t.cancel}</Button>
                  <Button variant="primary" disabled={busy === 'memo'}
                    onClick={() => void run('memo', () => onSaveMemo(memoDraft), t.memoSaved, () => setMemoEditing(false))}>
                    {busy === 'memo' ? t.saving : t.saveMemo}
                  </Button>
                </div>
              </div>
            ) : !(memo.summary || memo.thesis || memo.risks || memo.recommendation || memo.terms || memo.proposedAmount !== null) ? (
              <p className="text-sm text-gray-500">{t.memoEmpty}</p>
            ) : (
              <div className="space-y-3 text-sm">
                {memo.proposedAmount !== null && <p className="text-lg font-bold text-gray-900 tabular-nums">{formatAmountFull(memo.proposedAmount, memo.currency, locale)}</p>}
                {([[t.memoSummary, memo.summary], [t.memoThesis, memo.thesis], [t.memoRisks, memo.risks], [t.memoTerms, memo.terms], [t.memoRecommendation, memo.recommendation]] as const)
                  .filter(([, v]) => v).map(([l, v]) => (
                    <div key={l}><p className="text-[11px] text-gray-400 mb-0.5">{l}</p><p className="text-gray-700 whitespace-pre-line break-words">{v}</p></div>
                  ))}
                {memo.updatedAt && <p className="text-[11px] text-gray-400">{t.memoUpdated.replace('{name}', memo.updatedBy || '—').replace('{date}', formatDateTime(memo.updatedAt, locale))}</p>}
              </div>
            )}
            <div className="mt-2"><Notice notice={notices.memo ?? null} /></div>
          </Section>

          <Section title={t.conflicts}>
            {item.conflicts.length === 0 ? <p className="text-sm text-gray-500">{t.conflictsEmpty}</p> : (
              <ul className="space-y-2 mb-3">
                {item.conflicts.map(c => (
                  <li key={c.id} className="flex items-start gap-2 text-sm">
                    <ShieldAlert size={14} className={cn('mt-0.5 flex-shrink-0', c.recused ? 'text-rose-500' : 'text-amber-500')} />
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900">{c.memberName} <span className={cn('text-[11px] font-semibold ml-1', c.recused ? 'text-rose-600' : 'text-amber-600')}>{c.recused ? t.recused : t.conflictOnly}</span></p>
                      {c.nature && <p className="text-xs text-gray-600 break-words">{c.nature}</p>}
                      <p className="text-[11px] text-gray-400">{formatDateTime(c.at, locale)} · {t.recordedBy.replace('{name}', c.recordedBy)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {editable && (
              <div className="grid grid-cols-1 sm:grid-cols-[12rem_1fr] gap-2 border-t border-gray-50 pt-3">
                <Select value={cf.memberEmail} onChange={e => setCf(p => ({ ...p, memberEmail: e.target.value }))} aria-label={t.conflictMember}
                  options={members.map(m => ({ value: m.email, label: m.name }))} placeholder={t.conflictMember} />
                <Input value={cf.nature} onChange={e => setCf(p => ({ ...p, nature: e.target.value }))} placeholder={t.conflictNature} aria-label={t.conflictNature} />
                <label className="inline-flex items-center gap-2 text-xs text-gray-600">
                  <input type="checkbox" className="rounded border-gray-300" checked={cf.recused} onChange={e => setCf(p => ({ ...p, recused: e.target.checked }))} />
                  {t.conflictRecuse}
                </label>
                <div className="flex justify-end">
                  <Button variant="outline" size="sm" disabled={!cf.memberEmail || busy === 'conflict'}
                    onClick={() => void run('conflict', () => onConflict(cf), t.conflictSaved, () => setCf({ memberEmail: '', nature: '', recused: true }))}>
                    {busy === 'conflict' ? t.saving : t.declareConflict}
                  </Button>
                </div>
              </div>
            )}
            <div className="mt-2"><Notice notice={notices.conflict ?? null} /></div>
          </Section>

          <Section title={t.votes} action={<span className="text-[11px] text-gray-400">{t.eligibleCount.replace('{n}', String(eligible.length))}</span>}>
            <ul className="divide-y divide-gray-50 mb-3">
              {members.filter(m => m.voting).map(m => {
                const v = item.votes.find(x => sameEmail(x.memberEmail, m.email));
                const recused = isRecused(item, m.email);
                const absent = m.attendance !== 'present';
                return (
                  <li key={m.email} className="py-2 flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-gray-900">{m.name}</p>
                      {v && !recused && !absent && (v.rationale || v.conditions) && (
                        <p className="text-xs text-gray-600 break-words">{v.rationale}{v.conditions ? ` — ${t.voteConditions}: ${v.conditions}` : ''}</p>
                      )}
                      {v && <p className="text-[10px] text-gray-400">{formatDateTime(v.at, locale)}{v.recordedByEmail && !sameEmail(v.recordedByEmail, v.memberEmail) ? ` · ${t.recordedBy.replace('{name}', v.recordedBy)}` : ''}</p>}
                    </div>
                    {recused ? <span className="text-[11px] font-semibold text-rose-600">{t.recused}</span>
                      : absent ? <span className="text-[11px] text-gray-400">{m.attendance === 'absent' ? t.absent : t.unknownAttendance}</span>
                        : v ? <VoteBadge vote={v.vote} t={t} /> : <span className="text-[11px] text-gray-400">{t.notVoted}</span>}
                  </li>
                );
              })}
            </ul>
            {setAside > 0 && <p className="text-[11px] text-amber-600 mb-2">{t.setAside.replace('{n}', String(setAside))}</p>}
            {castTotal > 0 && (
              <div className="mb-3">
                <div className="flex h-2 rounded-full overflow-hidden bg-gray-100">
                  {VOTE_OPTIONS.filter(o => tally[o]).map(o => <div key={o} className={VOTE_STYLE[o].dot} style={{ width: `${(tally[o] / castTotal) * 100}%` }} />)}
                </div>
                <p className="text-[11px] text-gray-500 mt-1">{t.tally}: {VOTE_OPTIONS.filter(o => tally[o]).map(o => `${label(t.voteOptions, o)} ${tally[o]}`).join(' · ')}</p>
              </div>
            )}
            {editable && (eligible.length === 0 ? <p className="text-xs text-gray-400">{t.notEligible}</p> : (
              <div className="border-t border-gray-50 pt-3 space-y-2">
                <Select value={vote.memberEmail} onChange={e => setVote(p => ({ ...p, memberEmail: e.target.value }))} aria-label={t.conflictMember}
                  options={eligible.map(m => ({ value: m.email, label: m.name }))} placeholder={t.conflictMember} />
                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t.votes}>
                  {VOTE_OPTIONS.map(o => (
                    <button key={o} type="button" role="radio" aria-checked={vote.vote === o} onClick={() => setVote(p => ({ ...p, vote: o }))}
                      className={cn('px-3 py-1.5 rounded-full border text-xs font-medium transition-colors', vote.vote === o ? VOTE_STYLE[o].on : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50')}>
                      {label(t.voteOptions, o)}
                    </button>
                  ))}
                </div>
                <Input value={vote.rationale} onChange={e => setVote(p => ({ ...p, rationale: e.target.value }))} placeholder={t.voteRationale} aria-label={t.voteRationale} />
                {vote.vote === 'conditional' && (
                  <Input value={vote.conditions} onChange={e => setVote(p => ({ ...p, conditions: e.target.value }))} placeholder={`${t.voteConditions} *`} aria-label={t.voteConditions} />
                )}
                <p className="text-[11px] text-gray-400">{t.notEligible}</p>
                <div className="flex justify-end">
                  <Button variant="primary" size="sm"
                    disabled={!vote.memberEmail || !vote.vote || (vote.vote === 'conditional' && !vote.conditions.trim()) || busy === 'vote'}
                    onClick={() => void run('vote', () => onVote({ ...vote, vote: vote.vote as VoteOption }), t.voteSaved, () => setVote(p => ({ ...p, vote: '', rationale: '', conditions: '' })))}>
                    {busy === 'vote' ? t.saving : t.recordVote}
                  </Button>
                </div>
              </div>
            ))}
            <div className="mt-2"><Notice notice={notices.vote ?? null} /></div>
          </Section>
        </>
      )}

      <Section title={t.resolution}>
        {item.resolution ? (
          <div className="space-y-2">
            <OutcomeBadge outcome={item.resolution.outcome} t={t} />
            {!restricted && <p className="text-sm text-gray-700 whitespace-pre-line break-words">{item.resolution.rationale}</p>}
            {!restricted && item.resolution.conditions && <p className="text-sm text-gray-700"><span className="text-gray-400">{t.resConditions}: </span>{item.resolution.conditions}</p>}
            <p className="text-[11px] text-gray-400">{t.resolved.replace('{date}', formatDateTime(item.resolution.decidedAt, locale)).replace('{name}', item.resolution.decidedBy)}</p>
            <p className="text-[11px] text-gray-400">
              {t.resolutionBasis.replace('{rule}', label(t.rules, item.resolution.rule)).replace('{present}', String(item.resolution.present))
                .replace('{eligible}', String(item.resolution.eligible)).replace('{quorum}', item.resolution.quorumMet ? t.quorumYes : t.quorumNo)}
              {' · '}{t.tally}: {VOTE_OPTIONS.filter(o => item.resolution!.tally[o]).map(o => `${label(t.voteOptions, o)} ${item.resolution!.tally[o]}`).join(', ') || '—'}
            </p>
            {item.resolution.suggested && item.resolution.suggested !== item.resolution.outcome && (
              <p className="text-[11px] text-amber-600">{t.overrideNote.replace('{suggested}', label(t.outcomes, item.resolution.suggested))}</p>
            )}
            {!restricted && amendments.map(a => (
              <div key={a.seq} className="mt-2 border-l-2 border-amber-200 pl-3">
                <p className="text-xs text-gray-700 whitespace-pre-line break-words">{String(a.data.text ?? '')}</p>
                <p className="text-[10px] text-gray-400">{t.amend} · {formatDateTime(a.at, locale)} · {a.by}</p>
              </div>
            ))}
            {canAmend && !restricted && (
              <div className="border-t border-gray-50 pt-3 mt-2 space-y-2">
                <Textarea rows={2} value={amend} onChange={e => setAmend(e.target.value)} placeholder={t.amendText} aria-label={t.amendText} />
                <p className="text-[11px] text-gray-400">{t.amendHelp}</p>
                <div className="flex justify-end">
                  <Button variant="outline" size="sm" disabled={!amend.trim() || busy === 'amend'}
                    onClick={() => void run('amend', () => onAmend(amend), t.amendSaved, () => setAmend(''))}>{busy === 'amend' ? t.saving : t.amend}</Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-gray-600">{suggested ? t.suggested.replace('{outcome}', label(t.outcomes, suggested)) : t.noSuggestion}</p>
            {editable && !restricted && (
              <>
                <Select label={t.resOutcome} value={chosenOutcome} onChange={e => setRes(p => ({ ...p, outcome: e.target.value as Outcome }))}
                  options={OUTCOMES.map(o => ({ value: o, label: label(t.outcomes, o) }))} placeholder="—" />
                <Textarea label={`${t.resRationale} *`} rows={3} value={res.rationale} onChange={e => setRes(p => ({ ...p, rationale: e.target.value }))} />
                {chosenOutcome === 'conditional' && (
                  <Textarea label={`${t.resConditions} *`} rows={2} value={res.conditions} onChange={e => setRes(p => ({ ...p, conditions: e.target.value }))} />
                )}
                {chosenOutcome && suggested && chosenOutcome !== suggested && (
                  <p className="text-[11px] text-amber-600">{t.overrideNote.replace('{suggested}', label(t.outcomes, suggested))}</p>
                )}
                {resProblemText.filter(x => x !== t.errRationale && x !== t.errConditions).map(x => <p key={x} className="text-xs text-red-600">{x}</p>)}
                <p className="text-[11px] text-gray-400">{t.resolutionHelp}</p>
                <div className="flex justify-end">
                  <Button variant="primary" disabled={!chosenOutcome || resProblems.length > 0 || busy === 'resolve'}
                    onClick={() => {
                      if (!chosenOutcome || !window.confirm(t.resolutionHelp)) return;
                      void run('resolve', () => onResolve({ outcome: chosenOutcome, rationale: res.rationale, conditions: res.conditions }), label(t.outcomes, chosenOutcome));
                    }}>
                    {busy === 'resolve' ? t.saving : t.recordResolution}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
        <div className="mt-2"><Notice notice={notices.resolve ?? notices.amend ?? null} /></div>
      </Section>
    </div>
  );
}
