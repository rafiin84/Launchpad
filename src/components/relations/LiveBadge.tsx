import { RefreshCw } from 'lucide-react';
import type { RelText } from './relationsFormat';

/** "Live · updated 4:52 PM" — the screen re-reads on its own; clicking refreshes now. */
export default function LiveBadge({ t, at, locale, onRefresh }: { t: RelText; at: Date | null; locale: string; onRefresh: () => void }) {
  if (!at) return null;
  return (
    <button type="button" onClick={onRefresh} title={t.liveNote} className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-gray-700">
      <span className="relative flex w-1.5 h-1.5"><span className="absolute inline-flex w-full h-full rounded-full bg-emerald-300 animate-ping opacity-60" /><span className="relative inline-flex w-1.5 h-1.5 rounded-full bg-emerald-400" /></span>
      {t.updatedAt.replace('{time}', at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }))}<RefreshCw size={11} />
    </button>
  );
}
