import { cn } from '../../lib/cn';

/**
 * Card pieces for the investor's company page — the dashboard card style
 * (white rounded-3xl card, soft shadow) in the company page's teal / sky colours.
 */
export const CARD = 'bg-white rounded-3xl ring-1 ring-gray-100 shadow-[0_10px_30px_-20px_rgba(16,24,40,0.25)]';

export function Chip({ icon: Icon, tone = 'bg-teal-50 text-teal-600', size = 'w-9 h-9' }: { icon: React.ElementType; tone?: string; size?: string }) {
  return <span className={cn('rounded-xl flex items-center justify-center flex-shrink-0', size, tone)}><Icon size={15} /></span>;
}

export function CardHead({ icon, tone, title, sub, right }: { icon?: React.ElementType; tone?: string; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {icon && <Chip icon={icon} tone={tone} />}
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-bold text-gray-900">{title}</h3>
        {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** One label / value row with an icon. */
export function InfoRow({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-gray-50 last:border-0">
      <Chip icon={Icon} size="w-7 h-7" tone="bg-gray-50 text-gray-400" />
      <div className="min-w-0">
        <p className="text-[11px] text-gray-400">{label}</p>
        <div className="text-sm text-gray-800 break-words">{children}</div>
      </div>
    </div>
  );
}

/** A block of the founder's prose (problem, solution…) in a soft tile. */
export function StoryBlock({ icon, label, text, empty, wide }: { icon: React.ElementType; label: string; text: string; empty: string; wide?: boolean }) {
  return (
    <div className={cn('rounded-2xl bg-gray-50/70 ring-1 ring-gray-100 p-4 min-w-0', wide && 'md:col-span-2')}>
      <div className="flex items-center gap-2 mb-2">
        <Chip icon={icon} size="w-7 h-7" tone="bg-white text-teal-600 ring-1 ring-teal-100" />
        <p className="text-xs font-bold text-gray-900">{label}</p>
      </div>
      {text.trim()
        ? <p className="text-[13px] text-gray-700 leading-relaxed whitespace-pre-line break-words">{text.trim()}</p>
        : <p className="text-[13px] text-gray-400">{empty}</p>}
    </div>
  );
}
