import { Bot, Mail, Mic, Send } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '@/ui'
import { describeError } from '@/lib/describeError'
import type { HelperBrief, HelperScope } from './helperApi'
import { useSetAiKey } from './helperApi'

const LISTENING = [
  { title: 'Предложили ли промо-товар', text: 'В скольких разговорах фармацевт назвал товар из промо, когда покупатель спросил аналог.' },
  { title: 'Чего спрашивают, а нет', text: 'Товары, которые покупатели просят, а аптека отвечает «нет в наличии»: готовый список к заказу.' },
  { title: 'Консультация', text: 'Спросил ли фармацевт, для кого лекарство, предложил ли сопутствующее, объяснил ли приём.' },
  { title: 'Вежливость и очередь', text: 'Резкие ответы, долгие паузы, очередь в часы пик: по каждой аптеке и смене.' },
]

/** What the till microphones will add, shown as the next step (no data yet). */
export function ListeningTab() {
  return (
    <div>
      <div className="flex items-start gap-3">
        <span className="helper-icon-badge" aria-hidden>
          <Mic size={18} />
        </span>
        <div>
          <h3 className="font-bold text-ink-900">Когда в аптеках поставим микрофоны</h3>
          <p className="mt-0.5 max-w-2xl text-[13px] leading-relaxed text-ink-500">
            ИИ будет разбирать разговоры у кассы (без имён и телефонов покупателей) и добавит в этот отчёт четыре блока.
            Пока данных нет.
          </p>
        </div>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {LISTENING.map((l) => (
          <li key={l.title} className="helper-item helper-item-soon">
            <div className="font-semibold text-ink-800">{l.title}</div>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{l.text}</p>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The same findings as a morning message: Telegram or WhatsApp, the mail, or one's own ChatGPT or Claude. */
export function DeliveryPreview({
  open,
  onClose,
  brief,
  scope,
}: {
  open: boolean
  onClose: () => void
  brief: HelperBrief | undefined
  scope: HelperScope | undefined
}) {
  return (
    <Modal open={open} onClose={onClose} title="Так отчёт придёт людям" subtitle="Каждое утро после загрузки продаж" width={720}>
      <div className="grid gap-5 md:grid-cols-[300px_1fr]">
        <div className="helper-phone" aria-label="Сообщение в Telegram">
          <div className="helper-phone-head">
            <Send size={14} aria-hidden /> ePharm · Помощник
          </div>
          <div className="helper-bubble">
            <b>Доброе утро! {scope?.title}</b>
            <br />
            {brief?.headline}
            <ol className="mt-2 list-decimal space-y-1.5 pl-4">
              {brief?.findings.map((f) => (
                <li key={f.title}>
                  <b>{f.title}.</b> {f.action}
                </li>
              ))}
            </ol>
            <div className="mt-2 text-brand-green-700 underline">Открыть отчёт</div>
          </div>
        </div>
        <ul className="space-y-3 text-[13px] leading-relaxed text-ink-600">
          <li className="flex gap-3">
            <Send size={18} className="mt-0.5 shrink-0 text-brand-green-600" aria-hidden />
            <span>
              <b className="text-ink-800">Telegram или WhatsApp.</b> Каждому дивизионеру и МАС только про его аптеки, ссылка
              ведёт в этот отчёт.
            </span>
          </li>
          <li className="flex gap-3">
            <Mail size={18} className="mt-0.5 shrink-0 text-brand-green-600" aria-hidden />
            <span>
              <b className="text-ink-800">Почта.</b> Тот же разбор письмом, для директора сводка по всем дивизионам.
            </span>
          </li>
          <li className="flex gap-3">
            <Bot size={18} className="mt-0.5 shrink-0 text-brand-green-600" aria-hidden />
            <span>
              <b className="text-ink-800">Свой ChatGPT или Claude.</b> Кто хочет спрашивать сам («почему просел Рудный?»),
              подключает данные ePharm к своему ИИ: только чтение и только свои аптеки.
            </span>
          </li>
          <li className="text-[12px] text-ink-400">
            Это превью: рассылку включим, когда руководство одобрит формат.
          </li>
        </ul>
      </div>
    </Modal>
  )
}

/** The key of the AI service; the server checks it with one short request and keeps it encrypted. */
export function AiKeyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [key, setKey] = useState('')
  const save = useSetAiKey()
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Подключить ИИ"
      subtitle="Ключ OpenRouter (sk-or-…) или OpenAI (sk-…)"
      width={480}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-md btn-ghost" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="btn btn-md btn-primary"
            disabled={key.trim().length < 20 || save.isPending}
            onClick={() =>
              save.mutate(key.trim(), {
                onSuccess: () => {
                  setKey('')
                  onClose()
                },
              })
            }
          >
            {save.isPending ? 'Проверяем ключ…' : 'Подключить'}
          </button>
        </div>
      }
    >
      <input
        type="password"
        autoComplete="off"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder="sk-or-…"
        aria-label="Ключ ИИ"
        className="helper-search"
      />
      <p className="mt-2 text-[12px] leading-relaxed text-ink-400">
        Сервер проверит ключ коротким запросом и сохранит его зашифрованным. Прочитать его обратно нельзя. Разбор одного
        отчёта стоит около 2 центов и делается раз в день.
      </p>
      {save.isError && <p className="mt-2 text-[13px] text-surface-danger-strong">{describeError(save.error)}</p>}
    </Modal>
  )
}
