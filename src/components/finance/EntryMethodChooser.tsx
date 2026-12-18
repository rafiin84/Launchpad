import { ArrowRight, ArrowUp, Check, PencilLine } from 'lucide-react';
import { cn } from '../../lib/cn';
import type { StText } from './statementsFormat';

export type EntryMethod = 'upload' | 'manual';

/**
 * The first screen of the finance report editor: how the figures get in.
 * Two large cards — upload a document (read for you, then checked) or enter
 * the figures yourself. Either way ends in the same check-and-submit step,
 * and the user can switch method later.
 */
export default function EntryMethodChooser({ st, periodText, onPick }: {
  st: StText; periodText: string; onPick: (m: EntryMethod) => void;
}) {
  return (
    <div className="py-2">
      <div className="text-center max-w-xl mx-auto mb-6">
        <h3 className="text-xl font-bold tracking-tight text-gray-900">{st.chooserTitle.replace('{period}', periodText)}</h3>
        <p className="text-sm text-gray-500 mt-1.5">{st.chooserSubtitle}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <MethodCard
          onClick={() => onPick('upload')} badge={st.uploadBadge} badgeTone="bg-emerald-50 text-emerald-700 ring-emerald-100"
          title={st.uploadCardTitle} desc={st.uploadCardDesc} points={[st.uploadPoint1, st.uploadPoint2, st.uploadPoint3]}
          cta={st.uploadCardCta} art={<UploadArt />} glow="from-emerald-100/80 via-teal-50 to-white"
          footer={(
            <div className="flex flex-wrap gap-1.5">
              {[['XLSX', 'bg-emerald-50 text-emerald-700'], ['XLS', 'bg-emerald-50 text-emerald-700'], ['CSV', 'bg-sky-50 text-sky-700'], ['PDF', 'bg-rose-50 text-rose-600'], ['ODS', 'bg-amber-50 text-amber-700']].map(([f, tone]) => (
                <span key={f} className={cn('text-[10px] font-bold tracking-wide rounded-md px-1.5 py-0.5', tone)}>{f}</span>
              ))}
            </div>
          )} />
        <MethodCard
          onClick={() => onPick('manual')} badge={st.manualBadge} badgeTone="bg-violet-50 text-violet-700 ring-violet-100"
          title={st.manualCardTitle} desc={st.manualCardDesc} points={[st.manualPoint1, st.manualPoint2, st.manualPoint3]}
          cta={st.manualCardCta} art={<ManualArt />} glow="from-violet-100/80 via-indigo-50 to-white"
          footer={<p className="text-[11px] text-gray-400">{st.manualFooter}</p>} />
      </div>

      <p className="text-center text-[11px] text-gray-400 mt-5">{st.chooserNote}</p>
    </div>
  );
}

function MethodCard({ onClick, badge, badgeTone, title, desc, points, cta, art, glow, footer }: {
  onClick: () => void; badge: string; badgeTone: string; title: string; desc: string; points: string[]; cta: string;
  art: React.ReactNode; glow: string; footer: React.ReactNode;
}) {
  return (
    <button type="button" onClick={onClick}
      className="group text-left rounded-3xl bg-white ring-1 ring-gray-200 hover:ring-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 shadow-[0_10px_30px_-22px_rgba(16,24,40,0.35)] hover:shadow-[0_24px_48px_-24px_rgba(16,24,40,0.35)] hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col">
      <div className={cn('relative h-40 bg-gradient-to-br overflow-hidden', glow)}>{art}</div>
      <div className="p-5 flex-1 flex flex-col">
        <span className={cn('self-start text-[10px] font-semibold uppercase tracking-wider rounded-full px-2 py-0.5 ring-1', badgeTone)}>{badge}</span>
        <p className="mt-2.5 text-base font-bold text-gray-900">{title}</p>
        <p className="mt-1 text-sm text-gray-500 leading-relaxed">{desc}</p>
        <ul className="mt-4 space-y-2">
          {points.map(p => (
            <li key={p} className="flex items-start gap-2 text-[13px] text-gray-700">
              <span className="mt-0.5 w-4 h-4 rounded-full bg-gray-900 text-white flex items-center justify-center shrink-0"><Check size={10} strokeWidth={3} /></span>{p}
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-5 flex items-center justify-between gap-3">
          {footer}
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-900 shrink-0">
            {cta}<span className="w-7 h-7 rounded-full bg-gray-900 text-white flex items-center justify-center group-hover:translate-x-0.5 transition-transform"><ArrowRight size={14} /></span>
          </span>
        </div>
      </div>
    </button>
  );
}

/** A spreadsheet sheet with file badges and an upload arrow — drawn with divs, no image. */
function UploadArt() {
  return (
    <>
      <span aria-hidden className="absolute -top-10 -right-8 w-40 h-40 rounded-full bg-emerald-200/40" />
      <span aria-hidden className="absolute bottom-[-30px] left-[-20px] w-28 h-28 rounded-full bg-teal-100/70" />
      <div aria-hidden className="absolute left-1/2 top-6 -translate-x-1/2 w-52 rounded-xl bg-white shadow-lg ring-1 ring-black/5 p-3 rotate-[-3deg] group-hover:rotate-[-1deg] transition-transform duration-300">
        <div className="flex gap-1 mb-2">{[0, 1, 2].map(i => <span key={i} className="w-1.5 h-1.5 rounded-full bg-gray-200" />)}</div>
        <div className="grid grid-cols-[1.6fr_1fr_1fr_1fr] gap-x-1.5 gap-y-1.5">
          <span className="h-1.5 rounded bg-gray-300" />{[0, 1, 2].map(i => <span key={i} className="h-1.5 rounded bg-emerald-300" />)}
          {[0, 1, 2, 3].map(r => (
            <span key={r} className="contents">
              <span className="h-1.5 rounded bg-gray-200" />{[0, 1, 2].map(i => <span key={i} className={cn('h-1.5 rounded', r === 1 && i === 2 ? 'bg-emerald-400' : 'bg-gray-100')} />)}
            </span>
          ))}
        </div>
      </div>
      <span aria-hidden className="absolute left-[18%] top-[58%] text-[9px] font-bold text-white bg-emerald-500 rounded-md px-1.5 py-0.5 shadow rotate-[-8deg]">XLSX</span>
      <span aria-hidden className="absolute right-[17%] top-[16%] text-[9px] font-bold text-white bg-rose-400 rounded-md px-1.5 py-0.5 shadow rotate-[8deg]">PDF</span>
      <span aria-hidden className="absolute right-[22%] bottom-[14%] text-[9px] font-bold text-white bg-sky-400 rounded-md px-1.5 py-0.5 shadow rotate-[4deg]">CSV</span>
      <span aria-hidden className="absolute left-1/2 bottom-3 -translate-x-1/2 w-9 h-9 rounded-full bg-gray-900 text-white flex items-center justify-center shadow-lg group-hover:-translate-y-1 transition-transform duration-300">
        <ArrowUp size={16} />
      </span>
    </>
  );
}

/** A small form with filled fields and a pencil — drawn with divs, no image. */
function ManualArt() {
  return (
    <>
      <span aria-hidden className="absolute -top-12 -left-10 w-40 h-40 rounded-full bg-violet-200/40" />
      <span aria-hidden className="absolute bottom-[-34px] right-[-18px] w-32 h-32 rounded-full bg-indigo-100/70" />
      <div aria-hidden className="absolute left-1/2 top-6 -translate-x-1/2 w-52 rounded-xl bg-white shadow-lg ring-1 ring-black/5 p-3 rotate-[3deg] group-hover:rotate-[1deg] transition-transform duration-300 space-y-2">
        {[['w-10', 'w-20'], ['w-14', 'w-16'], ['w-8', 'w-24']].map(([l, v], i) => (
          <div key={i} className="flex items-center justify-between gap-2">
            <span className={cn('h-1.5 rounded bg-gray-200', l)} />
            <span className={cn('h-5 rounded-md ring-1 flex items-center justify-end px-1.5', i === 1 ? 'ring-violet-300 bg-violet-50' : 'ring-gray-200', 'w-24')}>
              <span className={cn('h-1.5 rounded', i === 1 ? 'bg-violet-400' : 'bg-gray-300', v === 'w-24' ? 'w-12' : v === 'w-20' ? 'w-10' : 'w-8')} />
            </span>
          </div>
        ))}
        <div className="flex justify-end"><span className="h-4 w-12 rounded-full bg-gray-900" /></div>
      </div>
      <span aria-hidden className="absolute left-1/2 bottom-3 -translate-x-1/2 w-9 h-9 rounded-full bg-gray-900 text-white flex items-center justify-center shadow-lg group-hover:-translate-y-1 transition-transform duration-300">
        <PencilLine size={15} />
      </span>
    </>
  );
}
