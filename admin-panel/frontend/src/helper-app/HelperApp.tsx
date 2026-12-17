// The assistant (INK-542), third version (17.12.2026): for division heads and managers, shown on a TV at a meeting
// (Sasha: «хлоп, как у этого дивизионера дела, переключились на него, потом на другого»). A page of its own at /helper,
// outside the admin shell. What is shown lives in the address: ?s=section&role&id&days=7|28&p=product&tv=1.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import './studio.css'
import { useHelperAccess, useHelperBrief, useHelperPeople, useHelperReport, type HelperRole } from './api'
import { AiKeyForm, Modal, Picker } from './Chrome'
import { demoListening, demoReviews } from './demo'
import { peersOf, stepPeer, type Group, type Section, type View } from './model'
import { periodText } from './period'
import { Listening } from './screens/Listening'
import { ProductPanel } from './screens/ProductPanel'
import { Products } from './screens/Products'
import { Sales } from './screens/Sales'
import { Voice } from './screens/Voice'

const SECTIONS: { id: Section; title: string; demo?: boolean }[] = [
  { id: 'sales', title: 'Продажи' },
  { id: 'products', title: 'Товары' },
  { id: 'voice', title: 'Отзывы', demo: true },
  { id: 'listening', title: 'Прослушка', demo: true },
]
const ROLES: HelperRole[] = ['director', 'division', 'manager', 'pharmacy']

interface State extends View {
  s: Section
  p: number | null
  tv: boolean
}

function readState(sp: URLSearchParams): State {
  const asked = (ROLES as string[]).includes(sp.get('role') ?? '') ? (sp.get('role') as HelperRole) : 'director'
  const id = asked === 'director' ? null : sp.get('id')
  const role = id ? asked : 'director'
  const p = Number(sp.get('p'))
  return {
    role,
    id: role === 'director' ? null : id,
    days: sp.get('days') === '7' ? 7 : 28,
    s: SECTIONS.find((x) => x.id === sp.get('s'))?.id ?? 'sales',
    p: Number.isInteger(p) && p > 0 ? p : null,
    tv: sp.get('tv') === '1',
  }
}

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export default function HelperApp() {
  const [sp, setSp] = useSearchParams()
  const state = readState(sp)
  const view: View = { role: state.role, id: state.id, days: state.days }
  const [aiOpen, setAiOpen] = useState(false)
  const setup = sp.get('setup') === '1'
  const access = useHelperAccess()
  const people = useHelperPeople()
  const report = useHelperReport(view)
  const brief = useHelperBrief(view)

  const set = useCallback(
    (next: Partial<State>) => {
      const m = { ...state, ...next }
      const q = new URLSearchParams()
      if (m.s !== 'sales') q.set('s', m.s)
      if (m.role !== 'director' && m.id) {
        q.set('role', m.role)
        q.set('id', m.id)
      }
      if (m.days === 7) q.set('days', '7')
      if (m.p) q.set('p', String(m.p))
      if (m.tv) q.set('tv', '1')
      if (setup) q.set('setup', '1')
      setSp(q)
      if (!('p' in next)) document.querySelector('.hs')?.scrollTo({ top: 0 })
    },
    [state, setSp, setup],
  )
  const openGroup = useCallback((g: Group) => set({ role: g.role, id: g.id, p: null }), [set])
  const openProduct = useCallback((id: number) => set({ p: id }), [set])

  const peers = useMemo(() => peersOf(view, people.data), [view.role, view.id, people.data]) // eslint-disable-line react-hooks/exhaustive-deps
  const prev = stepPeer(peers, view, -1)
  const next = stepPeer(peers, view, 1)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (state.p || typing(e.target) || e.altKey || e.ctrlKey || e.metaKey) return
      const to = e.key === 'ArrowLeft' ? prev : e.key === 'ArrowRight' ? next : null
      if (to) {
        e.preventDefault()
        set({ role: to.role, id: to.id })
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [prev, next, set, state.p])

  const toggleTv = () => {
    const on = !state.tv
    set({ tv: on })
    try {
      if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen?.()
      if (!on && document.fullscreenElement) void document.exitFullscreen?.()
    } catch {
      // A browser without fullscreen keeps the larger text all the same.
    }
  }

  const data = report.data
  const seed = `${view.role}|${view.id ?? ''}`
  const reviews = useMemo(() => demoReviews(data?.pharmacies ?? [], seed), [data, seed])
  const listening = useMemo(() => demoListening(data?.pharmacies ?? [], seed), [data, seed])

  if (access.isError || access.data?.allowed === false) {
    return (
      <Root tv={false}>
        <div className="hs-center">
          <b style={{ fontSize: '1.3em' }}>Помощник пока открыт только общей учётке HQ</b>
          <a className="hs-btn" href="/">Вернуться в админку</a>
        </div>
      </Root>
    )
  }

  const title = data?.scope.title ?? (view.role === 'director' ? 'Вся сеть' : view.id ?? '')
  const section = SECTIONS.find((x) => x.id === state.s)!

  return (
    <Root tv={state.tv}>
      <header className="hs-top">
        <div className="hs-top-in">
          <a className="hs-brand hs-tv-hide" href="/" title="Вернуться в админку">
            <i aria-hidden="true" /> Помощник ePharm
          </a>
          <div className="hs-who">
            <button className="hs-arrow" disabled={!prev} onClick={() => prev && set({ role: prev.role, id: prev.id })} aria-label={prev ? `Предыдущий: ${prev.title}` : 'Предыдущего нет'} title={prev?.title}>
              ←
            </button>
            <Picker people={people.data} view={view} title={title} pick={(v) => set({ ...v, p: null })} />
            <button className="hs-arrow" disabled={!next} onClick={() => next && set({ role: next.role, id: next.id })} aria-label={next ? `Следующий: ${next.title}` : 'Следующего нет'} title={next?.title}>
              →
            </button>
          </div>
          <div className="hs-seg" role="group" aria-label="Период">
            <button aria-pressed={view.days === 7} onClick={() => set({ days: 7 })}>Неделя</button>
            <button aria-pressed={view.days === 28} onClick={() => set({ days: 28 })}>4 недели</button>
          </div>
          <button className="hs-btn hs-wide-only" onClick={toggleTv} aria-pressed={state.tv}>
            {state.tv ? 'Обычный вид' : 'На телевизор'}
          </button>
          {setup && (
            <button className="hs-btn" onClick={() => setAiOpen(true)}>
              {access.data?.ai?.connected ? 'Ключ ИИ подключён' : 'Подключить ИИ'}
            </button>
          )}
        </div>
        <Tabs current={state.s} go={(s) => set({ s })} className="hs-tabs hs-top-tabs" />
      </header>

      <div className="hs-wrap">
        <div className="hs-head">
          <Crumbs view={view} division={data?.pharmacies[0]?.division ?? null} go={(v) => set({ ...v, p: null })} />
          <h1 className="hs-h1">{title}</h1>
          <p className="hs-sub">
            {[data?.scope.subtitle, data ? periodText(data).sentence : 'Собираю данные…'].filter(Boolean).join(' · ')}
            {section.demo && <span className="hs-demo">пример</span>}
          </p>
        </div>

        {report.isError && !data ? (
          <div className="hs-center">
            <b>Не получилось собрать отчёт</b>
            <button className="hs-btn" onClick={() => report.refetch()}>Попробовать ещё раз</button>
          </div>
        ) : !data ? (
          <div className="hs-center">
            <b style={{ fontSize: '1.2em' }}>Читаю продажи по {people.data?.pharmacies ?? 'всем'} аптекам…</b>
            <span className="hs-muted">Первый раз до минуты, дальше мгновенно</span>
          </div>
        ) : (
          <main style={{ opacity: report.isPlaceholderData ? 0.5 : 1, transition: 'opacity .2s' }} key={`${seed}|${view.days}|${state.s}`}>
            {state.s === 'sales' && (
              <Sales report={data} brief={brief.data} briefLoading={brief.isLoading} go={(s) => set({ s })} openGroup={openGroup} openProduct={openProduct} />
            )}
            {state.s === 'products' && <Products report={data} openProduct={openProduct} />}
            {state.s === 'voice' && <Voice initial={reviews} />}
            {state.s === 'listening' && <Listening data={listening} />}
          </main>
        )}
      </div>

      <Tabs current={state.s} go={(s) => set({ s })} className="hs-tabs hs-bottom" />

      {state.p && <ProductPanel view={view} product={state.p} onClose={() => set({ p: null })} />}
      {aiOpen && (
        <Modal title="Подключить ИИ" onClose={() => setAiOpen(false)}>
          <AiKeyForm onDone={() => setAiOpen(false)} />
        </Modal>
      )}
    </Root>
  )
}

function Tabs({ current, go, className }: { current: Section; go: (s: Section) => void; className: string }) {
  return (
    <nav className={className} aria-label="Разделы">
      {SECTIONS.map((s) => (
        <button key={s.id} className="hs-tab" aria-current={current === s.id ? 'page' : undefined} onClick={() => go(s.id)}>
          {s.title}
        </button>
      ))}
    </nav>
  )
}

function Root({ tv, children }: { tv: boolean; children: React.ReactNode }) {
  return <div className={tv ? 'hs tv' : 'hs'}>{children}</div>
}

function Crumbs({ view, division, go }: { view: View; division: number | null; go: (v: Partial<View>) => void }) {
  if (view.role === 'director') return null
  const items: { title: string; to?: Partial<View> }[] = [{ title: 'Вся сеть', to: { role: 'director', id: null } }]
  if (view.role !== 'division' && division != null) items.push({ title: `Дивизион ${division}`, to: { role: 'division', id: String(division) } })
  return (
    <nav className="hs-crumbs hs-tv-hide" aria-label="Где мы">
      {items.map((c, i) => (
        <span key={i} style={{ display: 'contents' }}>
          {i > 0 && <span aria-hidden="true">›</span>}
          <button onClick={() => c.to && go(c.to)}>{c.title}</button>
        </span>
      ))}
      <span aria-hidden="true">›</span>
    </nav>
  )
}
