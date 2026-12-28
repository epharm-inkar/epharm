// The frame of every page: the menu (at the side on a computer, at the bottom on a phone) and, for an administrator, whose
// eyes the cabinet is seen with.

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Cctv, ChevronDown, ClipboardList, GraduationCap, HandCoins, House, Images, Menu, MessageCircle, MessageSquareWarning, Mic, Package, Store } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { useOverview, usePeople, useShow, type Me, type People, type View } from './api'
import { DEMO } from './demo/on'
import { Go, useGo, viewKey } from './nav'
import { ShowSwitch } from './screens/NoSource'
import { Sheet, Skeleton } from './ui'

const SECTIONS = [
  { to: '', title: 'Сегодня', icon: House, phone: true },
  { to: 'network', title: 'Люди и аптеки', short: 'Аптеки', icon: Store, phone: true },
  { to: 'voice', title: 'Отзывы и жалобы', short: 'Отзывы', icon: MessageSquareWarning, phone: true },
  { to: 'tasks', title: 'Задания', icon: ClipboardList, phone: true },
  { to: 'products', title: 'Товары', icon: Package, phone: false },
  { to: 'saved', title: 'Спасённые продажи', icon: HandCoins, phone: false },
  { to: 'listen', title: 'Прослушка', icon: Mic, phone: false, show: true },
  ...(DEMO ? [{ to: 'cameras', title: 'Камеры', icon: Cctv, phone: false, show: true }] : []),
  { to: 'merch', title: 'Мерч', icon: Images, phone: false, show: true },
  { to: 'learning', title: 'Обучение', icon: GraduationCap, phone: false },
]

const active = (path: string, to: string) =>
  to === '' ? path === '/' : path === `/${to}` || path.startsWith(`/${to}/`) || (to === 'network' && path.startsWith('/pharmacy/'))

export function nameOf(view: View, people: People | undefined): { title: string; sub: string } {
  if (view.role === 'division') {
    const d = people?.divisions.find((x) => String(x.number) === view.id)
    return { title: d?.director || `Дивизион ${view.id}`, sub: `дивизион ${view.id}` }
  }
  if (view.role === 'manager') {
    const m = people?.managers.find((x) => x.name === view.id)
    return { title: view.id ?? '', sub: m ? `МАС, ${m.pharmacies} апт.` : 'МАС' }
  }
  if (view.role === 'pharmacy') return { title: `Аптека № ${view.id}`, sub: 'одна аптека' }
  return { title: 'Вся сеть', sub: 'директор' }
}

export function Frame({ me, view, children }: { me: Me; view: View; children: ReactNode }) {
  const { pathname } = useLocation()
  const people = usePeople()
  const show = useShow()
  const [picking, setPicking] = useState(false)
  // The number at «Отзывы и жалобы» comes with the first page; asking for it here keeps it on every page.
  const overview = useOverview(view)
  const waiting = overview.data?.openComplaints ?? 0
  const who = nameOf(view, people.data)

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const picker = me.admin ? (
    <button className="who" onClick={() => setPicking(true)} aria-haspopup="dialog">
      <span>
        <small>Смотрю как</small>
        <b>{who.title}</b>
        <small>{who.sub}</small>
      </span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
  ) : (
    <div className="who still">
      <span><b>{who.title}</b><small>{who.sub}</small></span>
      {viewKey(view) !== viewKey({ role: me.role, id: me.scopeId }) && <Go to="network?as=" className="link">К моим</Go>}
    </div>
  )

  return (
    <div className="frame">
      <aside className="side">
        <Go to="" className="brand">Кабинет аптек</Go>
        {picker}
        <nav aria-label="Разделы">
          {SECTIONS.filter((s) => !s.show || show.on).map((s) => (
            <Go key={s.to} to={s.to} className={active(pathname, s.to) ? 'on' : ''}>
              <s.icon size={20} aria-hidden="true" />
              {s.title}
              {s.to === 'voice' && waiting > 0 && <span className="tab-count">{waiting}</span>}
            </Go>
          ))}
          {me.admin && (
            <Go to="messages" className={active(pathname, 'messages') ? 'on apart' : 'apart'}>
              <MessageCircle size={20} aria-hidden="true" />
              WhatsApp
            </Go>
          )}
        </nav>
        {me.admin && <ShowSwitch on={show.on} />}
        {!me.delivery && !show.on && <p className="test">Тестовый режим. Людям ничего не уходит: ни в WhatsApp, ни на кассы, ни в 2ГИС.</p>}
      </aside>
      <div className="phone-top">{picker}</div>
      <main className="page">{children}</main>
      <nav className="bottom" aria-label="Разделы">
        {SECTIONS.filter((s) => s.phone).map((s) => (
          <Go key={s.to} to={s.to} className={active(pathname, s.to) ? 'on' : ''}>
            <span className="ico">
              <s.icon size={22} aria-hidden="true" />
              {s.to === 'voice' && waiting > 0 && <span className="dot" aria-label={`Открытых жалоб: ${waiting}`} />}
            </span>
            {s.short ?? s.title}
          </Go>
        ))}
        <Go to="more" className={['/more', '/products', '/saved', '/listen', '/cameras', '/merch', '/learning', '/messages'].some((p) => pathname.startsWith(p)) ? 'on' : ''}>
          <span className="ico"><Menu size={22} aria-hidden="true" /></span>
          Ещё
        </Go>
      </nav>
      {picking && <Picker view={view} people={people.data} close={() => setPicking(false)} />}
    </div>
  )
}

function Picker({ view, people, close }: { view: View; people: People | undefined; close: () => void }) {
  const [q, setQ] = useState('')
  const go = useGo()
  const { pathname } = useLocation()
  const need = q.trim().toLowerCase()
  const found = useMemo(() => {
    if (!people) return null
    const has = (...s: string[]) => s.join(' ').toLowerCase().includes(need)
    return {
      divisions: people.divisions.filter((d) => has(d.director, `дивизион ${d.number}`)),
      managers: people.managers.filter((m) => has(m.name)),
      pharmacies: need ? people.pharmacies.filter((p) => has(`№ ${p.profileId}`, p.city, p.address)).slice(0, 12) : [],
    }
  }, [people, need])
  const pick = (v: View) => {
    close()
    // A page of one thing (a task, a complaint) may not exist for another person: they start from its section.
    const section = pathname.split('/')[1] ?? ''
    const base = section === 'pharmacy' ? 'network' : section
    go(viewKey(v) ? `${base}?as=${encodeURIComponent(viewKey(v))}` : `${base}?as=`)
  }
  return (
    <Sheet title="Чьими глазами смотреть" close={close}>
      <input className="field" type="search" placeholder="Фамилия, город или номер аптеки" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Поиск человека или аптеки" />
      {!found ? <Skeleton /> : (
        <div className="picks">
          {!need && <ul><Line now={view} pick={pick} v={{ role: 'director', id: null }} title="Вся сеть" sub="как видит директор" /></ul>}
          {found.divisions.length > 0 && <><h3>Дивизионеры</h3><ul>{found.divisions.map((d) => <Line now={view} pick={pick} key={d.number} v={{ role: 'division', id: String(d.number) }} title={d.director || `Дивизион ${d.number}`} sub={`дивизион ${d.number}, ${d.pharmacies} апт.`} />)}</ul></>}
          {found.managers.length > 0 && <><h3>МАС</h3><ul>{found.managers.map((m) => <Line now={view} pick={pick} key={m.name} v={{ role: 'manager', id: m.name }} title={m.name} sub={`дивизион ${m.divisions.join(', ')}, ${m.pharmacies} апт.`} />)}</ul></>}
          {found.pharmacies.length > 0 && <><h3>Аптеки</h3><ul>{found.pharmacies.map((p) => <Line now={view} pick={pick} key={p.profileId} v={{ role: 'pharmacy', id: String(p.profileId) }} title={`№ ${p.profileId}`} sub={[p.city, p.address].filter(Boolean).join(', ')} />)}</ul></>}
          {need && !found.divisions.length && !found.managers.length && !found.pharmacies.length && <p className="muted">Никого не нашлось. Попробуйте фамилию без имени или номер аптеки.</p>}
        </div>
      )}
    </Sheet>
  )
}

function Line({ v, now, pick, title, sub }: { v: View; now: View; pick: (v: View) => void; title: string; sub: string }) {
  return (
    <li>
      <button aria-current={viewKey(v) === viewKey(now)} onClick={() => pick(v)}>
        <b>{title}</b>
        <span>{sub}</span>
      </button>
    </li>
  )
}
