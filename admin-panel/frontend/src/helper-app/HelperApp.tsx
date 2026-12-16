// The assistant studio (INK-542): a page of its own at /helper, outside the admin shell and its components.
// What the viewer looks at lives in the address: ?s=section&role=…&id=…&days=7|28.

import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import './studio.css'
import { useHelperAccess, useHelperBrief, useHelperPeople, useHelperReport, type HelperRole } from './api'
import { AiKeyForm, Modal, RolePicker } from './Chrome'
import { periodText } from './period'
import { demoListening, demoReviews } from './demo'
import type { Group, Section, View } from './model'
import { Listening } from './screens/Listening'
import { Products } from './screens/Products'
import { Sales } from './screens/Sales'
import { Voice } from './screens/Voice'

const SECTIONS: { id: Section; title: string; short: string; icon: string }[] = [
  { id: 'sales', title: 'Продажи', short: 'Продажи', icon: '◉' },
  { id: 'products', title: 'Товары', short: 'Товары', icon: '◆' },
  { id: 'voice', title: 'Отзывы', short: 'Отзывы', icon: '★' },
  { id: 'listening', title: 'Прослушка', short: 'Прослушка', icon: '◖' },
]
const ROLES: HelperRole[] = ['director', 'division', 'manager', 'pharmacy']

function readView(sp: URLSearchParams): { view: View; section: Section } {
  const role = (ROLES as string[]).includes(sp.get('role') ?? '') ? (sp.get('role') as HelperRole) : 'director'
  const id = role === 'director' ? null : sp.get('id')
  const section = (SECTIONS.find((s) => s.id === sp.get('s'))?.id ?? 'sales') as Section
  return { view: { role: id || role === 'director' ? role : 'director', id, days: sp.get('days') === '28' ? 28 : 7 }, section }
}

export default function HelperApp() {
  const [sp, setSp] = useSearchParams()
  const { view, section } = readView(sp)
  const [aiOpen, setAiOpen] = useState(false)
  const setup = sp.get('setup') === '1'
  const access = useHelperAccess()
  const people = useHelperPeople()
  const report = useHelperReport(view)
  const brief = useHelperBrief(view)

  const set = useCallback(
    (next: Partial<View> & { s?: Section }) => {
      const merged = { ...view, s: section, ...next }
      const q = new URLSearchParams()
      if (merged.s !== 'sales') q.set('s', merged.s)
      if (sp.get('setup')) q.set('setup', '1')
      if (merged.role !== 'director') q.set('role', merged.role)
      if (merged.id) q.set('id', merged.id)
      if (merged.days === 28) q.set('days', '28')
      setSp(q)
      document.querySelector('.hs')?.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [view, section, setSp, sp],
  )
  const openGroup = useCallback((g: Group) => set({ role: g.role, id: g.id }), [set])

  const data = report.data
  const seed = `${view.role}|${view.id ?? ''}`
  const reviews = useMemo(() => demoReviews(data?.pharmacies ?? [], seed), [data, seed])
  const listening = useMemo(() => demoListening(data?.pharmacies ?? [], seed), [data, seed])
  const stale = report.isPlaceholderData

  if (access.isError || access.data?.allowed === false) {
    return (
      <Studio>
        <div className="hs-scan">
          <div className="hs-orb" />
          <b style={{ fontSize: 20 }}>Помощник пока открыт только общей учётке HQ</b>
          <a className="hs-btn" href="/">Вернуться в админку</a>
        </div>
      </Studio>
    )
  }

  const crumbs = crumbsOf(view, data?.scope.title ?? '', data?.pharmacies[0]?.division ?? null)

  return (
    <Studio>
      <header className="hs-glass hs-top">
        <a className="hs-brand" href="/" title="Вернуться в админку" style={{ textDecoration: 'none' }}>
          <span className="hs-orb" /> <span>Помощник</span>
        </a>
        <Tabs section={section} go={(id) => set({ s: id })} fresh={reviews.some((r) => r.status === 'new')} />
        <div className="hs-top-right" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <RolePicker people={people.data} view={view} title={shortTitle(view, data?.scope.title)} pick={(v) => set(v)} />
        </div>
      </header>

      <div className="hs-crumbs">
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: 'contents' }}>
            {i > 0 && <span aria-hidden="true">›</span>}
            {c.go ? <button onClick={() => set(c.go!)}>{c.title}</button> : <span style={{ color: 'var(--ink)' }}>{c.title}</span>}
          </span>
        ))}
      </div>
      <div className="hs-row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div>
          <h1 className="hs-h1">{SECTIONS.find((s) => s.id === section)?.title}</h1>
          <p className="hs-sub">
            {data ? `${data.scope.title} · ${periodText(data).sentence}` : 'Собираю данные…'}
            {section === 'voice' || section === 'listening' ? ' · пример, как это будет работать' : ''}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="hs-seg" role="group" aria-label="Период">
            <button aria-pressed={view.days === 7} onClick={() => set({ days: 7 })}>7 дней</button>
            <button aria-pressed={view.days === 28} onClick={() => set({ days: 28 })}>28 дней</button>
          </div>
          {setup && <button className="hs-chip" onClick={() => setAiOpen(true)}>{access.data?.ai?.connected ? 'Ключ ИИ подключён' : 'Подключить ИИ'}</button>}
        </div>
      </div>

      {report.isError && !data ? (
        <div className="hs-scan">
          <b>Не получилось собрать отчёт</b>
          <button className="hs-btn" onClick={() => report.refetch()}>Попробовать ещё раз</button>
        </div>
      ) : !data ? (
        <div className="hs-scan">
          <div className="hs-orb" />
          <b style={{ fontSize: 18 }}>Читаю продажи по {people.data?.pharmacies ?? 'всем'} аптекам…</b>
          <span className="hs-muted">Первый раз до минуты, дальше мгновенно</span>
        </div>
      ) : (
        <main style={{ opacity: stale ? 0.55 : 1, transition: 'opacity .3s' }} key={`${seed}|${view.days}|${section}`}>
          {section === 'sales' && <Sales report={data} brief={brief.data} go={(s) => set({ s })} openGroup={openGroup} />}
          {section === 'products' && <Products report={data} />}
          {section === 'voice' && <Voice initial={reviews} />}
          {section === 'listening' && <Listening data={listening} />}
        </main>
      )}

      <Tabs section={section} go={(id) => set({ s: id })} fresh={reviews.some((r) => r.status === 'new')} bottom />

      {aiOpen && (
        <Modal title="Подключить ИИ" onClose={() => setAiOpen(false)}>
          <AiKeyForm onDone={() => setAiOpen(false)} />
        </Modal>
      )}
    </Studio>
  )
}

function Tabs({ section, go, fresh, bottom = false }: { section: Section; go: (s: Section) => void; fresh: boolean; bottom?: boolean }) {
  return (
    <nav className={bottom ? 'hs-tabs hs-bottom' : 'hs-tabs'} aria-label="Разделы">
      {SECTIONS.map((s) => (
        <button key={s.id} className="hs-tab" aria-current={section === s.id ? 'page' : undefined} onClick={() => go(s.id)}>
          <span aria-hidden="true">{s.icon}</span> {bottom ? s.short : s.title}
          {s.id === 'voice' && fresh && <span className="hs-dot" aria-label="есть новые" />}
        </button>
      ))}
    </nav>
  )
}

function Studio({ children }: { children: React.ReactNode }) {
  return (
    <div className="hs">
      <div className="hs-aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="hs-grain" aria-hidden="true" />
      <div className="hs-wrap">{children}</div>
    </div>
  )
}

function shortTitle(view: View, title: string | undefined): string {
  if (view.role === 'director') return 'Директор'
  return title ?? '…'
}

function crumbsOf(view: View, title: string, division: number | null): { title: string; go?: Partial<View> }[] {
  const root = { title: 'Вся сеть', go: view.role === 'director' ? undefined : { role: 'director' as HelperRole, id: null } }
  if (view.role === 'director') return [root]
  if (view.role === 'division') return [root, { title }]
  const div = division != null ? [{ title: `Дивизион ${division}`, go: { role: 'division' as HelperRole, id: String(division) } }] : []
  return [root, ...div, { title }]
}
