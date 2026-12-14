// «Помощник» (INK-542, demo for the shared HQ account): the network, a division or a network manager's pharmacies at a
// glance, with what grows, what falls, what is missing, promo, complaints, and the AI's findings on top.

import { ChevronRight, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { describeError } from '@/lib/describeError'
import { BriefCard } from './BriefCard'
import { GapsTab, ProductsTab, PromoTab } from './DetailTabs'
import { AiKeyDialog, DeliveryPreview, ListeningTab } from './Extras'
import { dayLabel, growth, money, signed, tone } from './format'
import type { HelperReport, HelperRole, HelperTab, HelperView } from './helperApi'
import { useHelperAccess, useHelperBrief, useHelperPeople, useHelperReport } from './helperApi'
import { Kpis } from './Kpis'
import { PharmacyMap } from './PharmacyMap'
import { SignalsTab } from './SignalsTab'
import { ViewPicker } from './ViewPicker'
import './helper.css'

type Tab = HelperTab | 'listening'
const ROLES: HelperRole[] = ['director', 'division', 'manager', 'pharmacy']
const TABS: Tab[] = ['pharmacies', 'products', 'gaps', 'promo', 'signals', 'listening']

function useView(): [HelperView, Tab, (patch: Partial<HelperView> & { tab?: Tab }, push?: boolean) => void] {
  const [params, setParams] = useSearchParams()
  const rawRole = params.get('role') as HelperRole | null
  const role: HelperRole = rawRole && ROLES.includes(rawRole) ? rawRole : 'director'
  const view: HelperView = {
    role,
    id: role === 'director' ? null : params.get('id'),
    days: params.get('days') === '28' ? 28 : 7,
  }
  const rawTab = params.get('tab') as Tab | null
  const tab: Tab = rawTab && TABS.includes(rawTab) ? rawTab : 'pharmacies'
  const set = (patch: Partial<HelperView> & { tab?: Tab }, push = false) => {
    const next = { ...view, tab, ...patch }
    const p = new URLSearchParams()
    if (next.role !== 'director') p.set('role', next.role)
    if (next.role !== 'director' && next.id) p.set('id', next.id)
    if (next.days === 28) p.set('days', '28')
    if (next.tab && next.tab !== 'pharmacies') p.set('tab', next.tab)
    setParams(p, { replace: !push })
  }
  return [view, tab, set]
}

function PharmacyCard({ report }: { report: HelperReport }) {
  const p = report.pharmacies[0]
  if (!p) return <p className="text-[13px] text-ink-400">По этой аптеке нет продаж за период</p>
  const g = growth(p.figures.amount, p.figures.amountBefore)
  const rows = [
    ['Дивизион', p.division ? `${p.division} · ${p.director}` : '—'],
    ['Менеджер аптек', p.manager || '—'],
    ['Категория', p.category || '—'],
    ['Ходовых товаров нет', String(p.missing)],
    ['Перестали продаваться', String(p.stopped)],
    ['Жалоб без решения', String(p.openSignals)],
  ]
  return (
    <div className="grid gap-5 md:grid-cols-[1fr_1fr]">
      <div className="helper-item">
        <div className="text-[12px] font-semibold text-ink-500">Продажи за {report.days} дней</div>
        <div className="mt-1 flex items-baseline gap-3">
          <span className="text-[26px] font-bold text-ink-900">{money(p.figures.amount)}</span>
          <span className={`helper-delta tone-${tone(g)}`}>{signed(g)}</span>
        </div>
        <div className="mt-1 text-[13px] text-ink-500">было {money(p.figures.amountBefore)}</div>
        <div className="helper-days" aria-label="Продажи по дням">
          {report.daily.map((d) => {
            const max = Math.max(1, ...report.daily.flatMap((x) => [x.amount, x.amountBefore]))
            return (
              <div key={d.day} className="helper-day" title={`${dayLabel(d.day)}: ${money(d.amount)} (было ${money(d.amountBefore)})`}>
                <i className="is-before" style={{ height: `${(d.amountBefore / max) * 100}%` }} />
                <i className="is-now" style={{ height: `${(d.amount / max) * 100}%` }} />
              </div>
            )
          })}
        </div>
      </div>
      <dl className="helper-item grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-400">{k}</dt>
            <dd className="text-right font-semibold text-ink-800">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export default function HelperPage() {
  const navigate = useNavigate()
  const access = useHelperAccess()
  const [view, tab, setView] = useView()
  const people = useHelperPeople()
  const report = useHelperReport(view)
  const brief = useHelperBrief(view)
  const [preview, setPreview] = useState(false)
  const [aiDialog, setAiDialog] = useState(false)
  const r = report.data
  const openSignals = useMemo(() => (r?.signals ?? []).filter((s) => s.status !== 'resolved').length, [r])

  if (access.isSuccess && !access.data.allowed) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center text-[14px] text-ink-500">
        Помощник пока открыт только общей учётке HQ.
      </div>
    )
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'pharmacies', label: view.role === 'pharmacy' ? 'Аптека' : view.role === 'director' ? 'Дивизионы' : 'Аптеки' },
    { id: 'products', label: 'Товары' },
    { id: 'gaps', label: 'Не хватает' },
    { id: 'promo', label: 'Промо' },
    { id: 'signals', label: `Жалобы${openSignals ? ` · ${openSignals}` : ''}` },
    { id: 'listening', label: 'Прослушка' },
  ]
  const drill = (role: HelperRole, id: string) => setView({ role, id, tab: 'pharmacies' }, true)

  return (
    <div className="helper-page mx-auto max-w-[1240px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[24px] font-bold tracking-[-0.015em] text-ink-900">
            <span className="helper-logo" aria-hidden>
              <Sparkles size={16} />
            </span>
            Помощник
          </h1>
          <p className="mt-1 text-[13px] text-ink-500">
            Продажи всех касс Стандарт-Н
            {people.data?.dataTo ? ` по ${dayLabel(people.data.dataTo)}` : ''}, обновляются каждое утро. Демо для руководства.
          </p>
        </div>
        <div role="tablist" aria-label="Период" className="helper-segment helper-segment-sm">
          {([7, 28] as const).map((d) => (
            <button key={d} type="button" role="tab" aria-selected={view.days === d} className={view.days === d ? 'is-active' : ''} onClick={() => setView({ days: d })}>
              {d === 7 ? '7 дней' : '4 недели'}
            </button>
          ))}
        </div>
      </header>

      <div className="mt-4">
        <ViewPicker people={people.data} role={view.role} id={view.id} onPick={(role, id) => setView({ role, id, tab: 'pharmacies' }, true)} />
      </div>

      <nav aria-label="Где вы" className="helper-crumbs">
        {view.role !== 'director' && (
          <>
            <button type="button" onClick={() => setView({ role: 'director', id: null }, true)}>
              Вся сеть
            </button>
            <ChevronRight size={14} aria-hidden />
          </>
        )}
        <span className="font-bold text-ink-900">{r?.scope.title ?? '…'}</span>
        {r?.scope.subtitle && <span className="text-ink-400">· {r.scope.subtitle}</span>}
        {r && r.scope.role !== 'pharmacy' && <span className="text-ink-400">· {r.scope.pharmacies} аптек</span>}
        {view.role === 'pharmacy' && (
          <button type="button" className="helper-link ml-auto" onClick={() => navigate(-1)}>
            Назад
          </button>
        )}
      </nav>

      <div className="mt-3">
        <BriefCard
          brief={brief.data}
          loading={brief.isFetching}
          failed={brief.isError}
          ai={access.data?.ai}
          onOpenTab={(t) => setView({ tab: t })}
          onConnectAi={() => setAiDialog(true)}
          onPreview={() => setPreview(true)}
        />
      </div>

      {report.isError && !r && (
        <p className="mt-6 rounded-xl bg-surface-danger px-4 py-3 text-[13px] text-surface-danger-strong">
          {describeError(report.error)}
        </p>
      )}
      {report.isLoading && <div className="helper-skeleton mt-4 h-28" aria-busy="true" />}

      {r && (
        <div className={report.isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="mt-4">
            <Kpis report={r} />
            <p className="mt-2 text-[12px] text-ink-400">
              {dayLabel(r.from)} – {dayLabel(r.to)} против {dayLabel(r.previousFrom)} – {dayLabel(r.previousTo)}
              {!r.complete && ' · за прошлый период загружены не все дни, сравнение неполное'}
            </p>
          </div>

          <section className="helper-panel mt-5">
            <div role="tablist" aria-label="Разделы отчёта" className="helper-tabs">
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''} onClick={() => setView({ tab: t.id })}>
                  {t.label}
                </button>
              ))}
            </div>
            <div className="p-4 sm:p-5" role="tabpanel">
              {tab === 'pharmacies' &&
                (r.scope.role === 'pharmacy' ? <PharmacyCard report={r} /> : <PharmacyMap report={r} onDrill={drill} />)}
              {tab === 'products' && <ProductsTab report={r} />}
              {tab === 'gaps' && <GapsTab report={r} />}
              {tab === 'promo' && <PromoTab report={r} />}
              {tab === 'signals' && <SignalsTab signals={r.signals} />}
              {tab === 'listening' && <ListeningTab />}
            </div>
          </section>
        </div>
      )}

      <DeliveryPreview open={preview} onClose={() => setPreview(false)} brief={brief.data} scope={r?.scope} />
      <AiKeyDialog open={aiDialog} onClose={() => setAiDialog(false)} />
    </div>
  )
}
