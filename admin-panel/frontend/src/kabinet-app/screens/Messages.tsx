// For the administrator: the WhatsApp number, whom it writes to, and every message the rules wrote.

import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import { makeLink, useContacts, useNotices, useSetPhone, useShow, useWantWhatsapp, useWhatsapp, type Contact, type Me, type Notice, type Whatsapp } from '../api'
import { DEMO } from '../demo/on'
import { phone, plural, when } from '../format'
import { Title } from '../parts'
import { problem } from '../session'
import { Empty, Failed, Sheet, Skeleton, Tabs, useTell } from '../ui'
import { ChatExample } from './ChatExample'

type Tab = 'messages' | 'phones'
const STATUS: Record<Notice['status'], string> = { held: 'не отправлено, тестовый режим или нет телефона', queued: 'ждёт отправки', sending: 'отправляется', sent: 'отправлено', failed: 'не ушло' }

export function Messages({ me }: { me: Me }) {
  const [tab, setTab] = useState<Tab>('messages')
  const show = useShow()
  if (DEMO) return <><Title help="messages">WhatsApp</Title><ChatExample /></>
  return (
    <>
      <Title help="messages">WhatsApp</Title>
      {show.on && <ChatExample />}
      <Connection />
      <Tabs label="Что показать" value={tab} pick={setTab} options={[{ id: 'messages', title: 'Сообщения' }, { id: 'phones', title: 'Телефоны' }]} />
      {tab === 'messages' ? <NoticeList /> : <Phones me={me} />}
    </>
  )
}

function Connection() {
  const q = useWhatsapp()
  const want = useWantWhatsapp()
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')
  if (q.isPending) return <Skeleton rows={2} />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const w = q.data
  const set = async (on: boolean) => {
    setError('')
    try {
      await want.mutateAsync(on)
      setSure(false)
    } catch (e) {
      setError(problem(e))
    }
  }
  return (
    <section className="connection">
      <State w={w} />
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="actions">
        {!w.wanted && <button className="btn main" disabled={want.isPending || w.status === 'absent'} onClick={() => void set(true)}>Подключить номер</button>}
        {w.wanted && <button className="btn" onClick={() => setSure(true)}>Отключить</button>}
      </div>
      {sure && (
        <Sheet title="Отключить WhatsApp" close={() => setSure(false)}>
          <p>Номер отвяжется, сообщения перестанут уходить. Чтобы вернуть, понадобится снова считать код телефоном.</p>
          <div className="actions"><button className="btn danger" disabled={want.isPending} onClick={() => void set(false)}>Отключить</button><button className="btn" onClick={() => setSure(false)}>Оставить</button></div>
        </Sheet>
      )}
    </section>
  )
}

function State({ w }: { w: Whatsapp }) {
  if (w.status === 'absent') return <><h2>Служба WhatsApp не запущена</h2><p className="muted">{w.seenAt ? `Последний раз отвечала ${when(w.seenAt)}.` : 'Она ещё ни разу не подключалась к кабинету.'} Номер можно привязать, когда служба заработает.</p></>
  if (w.status === 'connected') return <><h2>Подключён {w.account ? phone(w.account) : ''}</h2><p className="muted">Сегодня отправили {w.sentToday}. Пишем с 9:00 до 20:00, одному человеку не больше трёх сообщений в день, срочные жалобы сверх этого.</p></>
  if (w.status === 'qr' && w.qr) return <><h2>Считайте код телефоном</h2><p className="muted">WhatsApp на телефоне: Настройки, Связанные устройства, Привязка устройства. Код меняется сам.</p><Qr text={w.qr} /></>
  if (w.status === 'error') return <><h2>WhatsApp не работает</h2><p className="bad">{w.detail || 'Причина неизвестна'}</p></>
  if (w.wanted) return <><h2>Подключаю</h2><p className="muted">{w.detail || 'Обычно до минуты.'}</p></>
  return <><h2>Номер не подключён</h2><p className="muted">{w.detail || 'Понадобится телефон с этим номером, чтобы считать код.'}</p></>
}

function Qr({ text }: { text: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let live = true
    QRCode.toDataURL(text, { margin: 2, width: 520, errorCorrectionLevel: 'L' }).then((url) => live && setSrc(url)).catch(() => live && setSrc(''))
    return () => {
      live = false
    }
  }, [text])
  return src ? <img className="qr" src={src} alt="Код для привязки WhatsApp" /> : <Skeleton rows={3} />
}

function NoticeList() {
  const q = useNotices()
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  if (!q.data.length) return <div className="panel"><Empty title="Сообщений ещё не было"><p>Правила уже работают: новая жалоба, просроченное задание или утренняя сводка появятся здесь с текстом и получателем, даже пока ничего не отправляется.</p></Empty></div>
  return (
    <ul className="panel list notices">
      {q.data.map((n) => (
        <li key={n.id}>
          <span className="grow"><b>{n.to}</b><small>{STATUS[n.status]}, {when(n.sentAt ?? n.createdAt)}{n.error ? `. ${n.error}` : ''}</small><span className="body">{n.text}</span></span>
        </li>
      ))}
    </ul>
  )
}

function Phones({ me }: { me: Me }) {
  const q = useContacts()
  const [need, setNeed] = useState('')
  const list = useMemo(() => {
    const s = need.trim().toLowerCase()
    return (q.data ?? []).filter((c) => !s || `${c.title} ${c.subtitle} ${c.phone}`.toLowerCase().includes(s))
  }, [q.data, need])
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const none = q.data.filter((c) => !c.phone).length
  return (
    <>
      <p className="muted">{none ? `Без телефона ${none} ${plural(none, 'человек', 'человека', 'человек')}: им сообщения не уйдут.` : 'Телефоны есть у всех.'}</p>
      <input className="field" type="search" value={need} onChange={(e) => setNeed(e.target.value)} placeholder="Фамилия" aria-label="Найти человека" />
      <ul className="panel list phones">{list.map((c) => <PhoneLine key={`${c.role}${c.scopeId}${c.phone}`} c={c} me={me} />)}</ul>
    </>
  )
}

function PhoneLine({ c, me }: { c: Contact; me: Me }) {
  const save = useSetPhone()
  const tell = useTell()
  const [value, setValue] = useState(c.phone ? phone(c.phone) : '')
  const [error, setError] = useState('')
  const changed = value.replace(/\D/g, '') !== c.phone
  const submit = async () => {
    setError('')
    try {
      await save.mutateAsync({ role: c.role, scopeId: c.scopeId, phone: value })
      tell(value.trim() ? 'Телефон сохранён' : 'Телефон убран')
    } catch (e) {
      setError(problem(e))
    }
  }
  const link = async () => {
    try {
      await navigator.clipboard.writeText(await makeLink(c.role, c.scopeId))
      tell('Ссылка для входа скопирована, работает сутки')
    } catch (e) {
      setError(problem(e))
    }
  }
  return (
    <li>
      <span className="grow"><b>{c.title}</b><small>{c.subtitle}</small>{error && <span className="bad" role="alert">{error}</span>}</span>
      <form className="actions" onSubmit={(e) => { e.preventDefault(); void submit() }}>
        <input className="field" type="tel" inputMode="tel" value={value} onChange={(e) => setValue(e.target.value)} placeholder="+7 701 123-45-67" aria-label={`Телефон: ${c.title}`} />
        {changed && <button className="btn main" disabled={save.isPending}>Сохранить</button>}
        {me.peopleSignIn && <button type="button" className="btn" onClick={() => void link()}>Ссылка для входа</button>}
      </form>
    </li>
  )
}
