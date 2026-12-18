import { useState } from 'react';
import { Input, Select, Textarea } from '../ui/Input';
import { Button } from '../ui/Button';
import { ModalFrame } from '../portfolio/portfolioUi';
import { cn } from '../../lib/cn';
import { PLATFORMS, SENTIMENTS, type Sentiment } from '../../lib/socialRadar';
import type { MentionInput } from '../../services/crmSocialRadar';
import { SENTIMENT_TONE, platformLabel, type RadarText } from './radarFormat';

const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const num = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v))));

/** An investor records a real post about a portfolio company (saved as "Logged manually", never as dummy data). */
export default function LogMentionModal({ companies, defaultCompanyId, t, saving, error, onSave, onClose }: {
  companies: Array<{ id: string; name: string }>; defaultCompanyId: string; t: RadarText;
  saving: boolean; error: string; onSave: (i: MentionInput) => void; onClose: () => void;
}) {
  const [companyId, setCompanyId] = useState(defaultCompanyId || '');
  const [platform, setPlatform] = useState('X');
  const [sentiment, setSentiment] = useState<Sentiment>('Neutral');
  const [text, setText] = useState('');
  const [authorName, setAuthor] = useState('');
  const [url, setUrl] = useState('');
  const [postedAt, setPostedAt] = useState(nowLocal());
  const [topic, setTopic] = useState('');
  const [likes, setLikes] = useState('');
  const [comments, setComments] = useState('');
  const [shares, setShares] = useState('');
  const [invalid, setInvalid] = useState(false);

  function submit() {
    if (!companyId || !text.trim() || !postedAt) { setInvalid(true); return; }
    onSave({ companyId, platform, sentiment, text, authorName, url, postedAt, topic, likes: num(likes), comments: num(comments), shares: num(shares) });
  }

  return (
    <ModalFrame title={t.formTitle} onClose={onClose}
      footer={<>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t.cancel}</Button>
        <Button type="button" variant="primary" onClick={submit} disabled={saving}>{saving ? t.formSaving : t.formSave}</Button>
      </>}>
      <div className="space-y-4">
        <p className="text-xs text-gray-500">{t.formNote}</p>
        {(error || invalid) && <div role="alert" className="bg-red-50 border border-red-100 text-red-600 text-sm rounded-xl px-4 py-3">{error || t.formRequired}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {companies.length === 1 ? (
            <div>
              <p className="block text-sm font-medium text-gray-700 mb-1.5">{t.formCompany}</p>
              <p className="h-10 flex items-center px-3 rounded-xl bg-gray-50 ring-1 ring-gray-200 text-sm text-gray-800 truncate">{companies[0].name}</p>
            </div>
          ) : (
            <Select label={t.formCompany} value={companyId} onChange={e => setCompanyId(e.target.value)} placeholder="—"
              options={companies.map(c => ({ value: c.id, label: c.name }))} />
          )}
          <Select label={t.formPlatform} value={platform} onChange={e => setPlatform(e.target.value)}
            options={PLATFORMS.map(p => ({ value: p, label: platformLabel(p) }))} />
        </div>
        <fieldset>
          <legend className="block text-sm font-medium text-gray-700 mb-1.5">{t.formSentiment}</legend>
          <div className="grid grid-cols-3 gap-2">
            {SENTIMENTS.map(s => (
              <button key={s} type="button" aria-pressed={sentiment === s} onClick={() => setSentiment(s)}
                className={cn('h-9 rounded-xl text-sm font-medium ring-1 transition-colors', sentiment === s ? SENTIMENT_TONE[s].pill + ' ring-2' : 'ring-gray-200 text-gray-500 hover:ring-gray-300')}>
                {t.sentiment[s]}
              </button>
            ))}
          </div>
        </fieldset>
        <Textarea label={t.formText} value={text} onChange={e => setText(e.target.value)} rows={4} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input label={t.formAuthor} value={authorName} onChange={e => setAuthor(e.target.value)} />
          <Input label={t.formDate} type="datetime-local" value={postedAt} onChange={e => setPostedAt(e.target.value)} />
        </div>
        <Input label={t.formUrl} type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Input label={t.formTopic} value={topic} onChange={e => setTopic(e.target.value)} />
          <Input label={t.formLikes} type="number" min={0} value={likes} onChange={e => setLikes(e.target.value)} />
          <Input label={t.formComments} type="number" min={0} value={comments} onChange={e => setComments(e.target.value)} />
          <Input label={t.formShares} type="number" min={0} value={shares} onChange={e => setShares(e.target.value)} />
        </div>
      </div>
    </ModalFrame>
  );
}
