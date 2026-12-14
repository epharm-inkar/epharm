import { useState } from 'react'
import { describeError } from '@/lib/describeError'
import type { HelperSignal, SignalStatus } from './helperApi'
import { useUpdateSignal } from './helperApi'

const SOURCE: Record<string, string> = {
  site: 'Чат сайта',
  instagram: 'Instagram',
  bot: 'Чат-бот',
  '2gis': '2ГИС',
  google: 'Google',
}
const STATUS: Record<SignalStatus, string> = { new: 'Новая', in_work: 'В работе', resolved: 'Решена' }

function when(iso: string) {
  return new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function daysOpen(iso: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000))
}

function SignalCard({ s, onResolved }: { s: HelperSignal; onResolved: (id: string) => void }) {
  const update = useUpdateSignal()
  const [writing, setWriting] = useState(false)
  const [note, setNote] = useState('')
  const save = (status: SignalStatus, text?: string) =>
    update.mutate(
      { id: s.id, status, note: text },
      {
        onSuccess: () => {
          setWriting(false)
          if (status === 'resolved') onResolved(s.id)
        },
      },
    )
  return (
    <li className={`helper-signal is-${s.status}`}>
      <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-400">
        <span className={`helper-status is-${s.status}`}>{STATUS[s.status]}</span>
        <span>{SOURCE[s.source] ?? s.source}</span>
        <span>·</span>
        <span>{when(s.receivedAt)}</span>
        {s.status !== 'resolved' && <span>· {daysOpen(s.receivedAt)} дн. без решения</span>}
      </div>
      <div className="mt-1.5 font-bold text-ink-900">{s.topic}</div>
      <div className="text-[13px] text-ink-500">
        {s.number ? `№ ${s.number} · ` : ''}
        {s.place}
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-ink-700">{s.text}</p>
      {s.resolution && (
        <p className="helper-resolution">
          <b>{s.status === 'resolved' ? 'Что сделали' : 'Заметка'}:</b> {s.resolution}
          {s.updatedBy ? <span className="text-ink-400"> · {s.updatedBy}, {when(s.updatedAt)}</span> : null}
        </p>
      )}
      {writing ? (
        <div className="mt-3">
          <textarea
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={1000}
            placeholder="Что сделали: позвонили покупателю, заменили товар, поговорили с фармацевтом…"
            aria-label="Что сделали"
            className="helper-note"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!note.trim() || update.isPending}
              onClick={() => save('resolved', note.trim())}
            >
              Сохранить: решена
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setWriting(false)}>
              Отмена
            </button>
          </div>
        </div>
      ) : (
        s.status !== 'resolved' && (
          <div className="mt-3 flex flex-wrap gap-2">
            {s.status === 'new' && (
              <button type="button" className="btn btn-sm btn-outline" disabled={update.isPending} onClick={() => save('in_work')}>
                Взять в работу
              </button>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setWriting(true)}>
              Решена…
            </button>
          </div>
        )
      )}
      {update.isError && <p className="mt-2 text-[12px] text-surface-danger-strong">{describeError(update.error)}</p>}
    </li>
  )
}

/** Complaints from the chat of the site and Instagram; 2GIS and Google reviews next. */
export function SignalsTab({ signals }: { signals: HelperSignal[] }) {
  const [filter, setFilter] = useState<'open' | 'all'>('open')
  // A complaint resolved here stays in view until the page is left, so the note just written is seen saved.
  const [justResolved, setJustResolved] = useState<string[]>([])
  const open = signals.filter((s) => s.status !== 'resolved')
  const shown = filter === 'open' ? signals.filter((s) => s.status !== 'resolved' || justResolved.includes(s.id)) : signals
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Какие жалобы" className="helper-segment helper-segment-sm">
          <button type="button" role="tab" aria-selected={filter === 'open'} className={filter === 'open' ? 'is-active' : ''} onClick={() => setFilter('open')}>
            Без решения · {open.length}
          </button>
          <button type="button" role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'is-active' : ''} onClick={() => setFilter('all')}>
            Все · {signals.length}
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          <span className="helper-chip">Сайт и Instagram: подключено</span>
          <span className="helper-chip is-soon">Отзывы 2ГИС и Google: следующий шаг</span>
        </div>
      </div>
      {!shown.length && (
        <p className="rounded-xl bg-paper-input px-4 py-6 text-center text-[13px] text-ink-500">
          {filter === 'open' ? 'Все жалобы по этим аптекам решены' : 'По этим аптекам жалоб не было'}
        </p>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {shown.map((s) => (
          <SignalCard key={s.id} s={s} onResolved={(id) => setJustResolved((list) => [...list, id])} />
        ))}
      </ul>
    </div>
  )
}
