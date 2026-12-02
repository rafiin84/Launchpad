import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Button } from '../ui/Button';
import { Notice } from '../dealflow/dealUi';
import { Section, type ICText } from './icUi';

export default function ICMinutesTab({
  minutes, finalized, canEdit, restricted, t, onSave, onFinalize,
}: {
  minutes: string;
  finalized: boolean;
  canEdit: boolean;
  restricted: boolean;
  t: ICText;
  onSave: (text: string) => Promise<string | null>;
  onFinalize: (text: string) => Promise<string | null>;
}) {
  const [draft, setDraft] = useState(minutes);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const editable = canEdit && !finalized;

  async function run(key: string, fn: () => Promise<string | null>, ok: string) {
    setBusy(key); setNotice(null);
    const err = await fn();
    setBusy('');
    setNotice(err ? { ok: false, message: err } : { ok: true, message: ok });
  }

  if (restricted) {
    return <Section title={t.tabMinutes}><p className="text-sm text-violet-700 flex items-center gap-2"><Lock size={13} /> {t.restricted}</p></Section>;
  }

  return (
    <Section title={t.tabMinutes} action={finalized ? <span className="inline-flex items-center gap-1 text-xs text-gray-500"><Lock size={12} /> {t.finalized}</span> : undefined}>
      {editable ? (
        <>
          <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={14} placeholder={t.minutesPlaceholder} aria-label={t.tabMinutes}
            className="w-full bg-white border border-gray-200 rounded-xl text-sm text-gray-900 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-black/10" />
          <div className="flex flex-wrap justify-end gap-2 mt-3">
            <Button variant="outline" onClick={() => void run('save', () => onSave(draft), t.minutesSaved)} disabled={!!busy || draft === minutes}>
              {busy === 'save' ? t.saving : t.saveMinutes}
            </Button>
            <Button variant="primary" disabled={!!busy || !draft.trim()}
              onClick={() => { if (window.confirm(t.finalizeConfirm)) void run('final', () => onFinalize(draft), t.finalized); }}>
              <Lock size={13} className="mr-1.5" /> {busy === 'final' ? t.saving : t.finalize}
            </Button>
          </div>
        </>
      ) : minutes ? <p className="text-sm text-gray-700 whitespace-pre-line break-words">{minutes}</p> : <p className="text-sm text-gray-500">{t.minutesEmpty}</p>}
      <div className="mt-2"><Notice notice={notice} /></div>
    </Section>
  );
}
