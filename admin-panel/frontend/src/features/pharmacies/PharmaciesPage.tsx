// Pharmacies — Сеть аптек ТЗ §3.2.
// Этап 3.4: подключён реальный backend через usePharmacies / useChains.

import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Empty, Metric, PageHeader, SearchInput, Tabs, useToast, type TabItem } from '@/ui'
import { IconPharmacy, IconShield, IconLift, IconPlus } from '@/ui/icons'
import type { CreatePharmacyRequest, PharmacyDto, PharmacyGroup } from '@/lib/api-types'
import { useChains, useCreatePharmacy, usePharmacies } from '@/lib/queries/pharmacies'
import { describeError } from '@/lib/describeError'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { useT } from '@/i18n'
import { CreatePharmacyModal } from './CreatePharmacyModal'

type PhTab = 'all' | PharmacyGroup

const TAB_KEYS: Record<PhTab, string> = {
  all: 'ph.tabAll',
  pilot: 'ph.tabPilot',
  control: 'ph.tabControl',
  rolled: 'ph.tabRolled',
}

export default function PharmaciesPage() {
  const t = useT()
  const toast = useToast()
  const navigate = useNavigate()
  const [tab, setTab] = useState<PhTab>('all')
  const [q, setQ] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const mobileList = useNarrowPharmacyList()

  const { data: chains = [] } = useChains()
  const { data: pharmacies = [], isLoading, isError, error, refetch } = usePharmacies()
  const createPharmacy = useCreatePharmacy()

  const hasData = pharmacies.length > 0
  const showFullError = isError && !hasData
  const showWarningBanner = isError && hasData

  const counts = useMemo(() => {
    return {
      all: pharmacies.length,
      pilot: pharmacies.filter((p) => p.group === 'pilot').length,
      control: pharmacies.filter((p) => p.group === 'control').length,
      rolled: pharmacies.filter((p) => p.group === 'rolled').length,
    }
  }, [pharmacies])

  const filtered = useMemo<PharmacyDto[]>(() => {
    return pharmacies.filter((p) => {
      if (tab !== 'all' && p.group !== tab) return false
      if (!q) return true
      return `${p.id} ${p.name} ${p.chainName} ${p.city} ${p.district} ${p.addr}`
        .toLowerCase().includes(q.trim().toLowerCase())
    })
  }, [pharmacies, q, tab])

  const tabs: TabItem<PhTab>[] = (['all', 'pilot', 'control', 'rolled'] as PhTab[]).map((v) => ({
    value: v,
    label: t(TAB_KEYS[v]),
    count: counts[v],
  }))

  // Клик по строке → страница-редактор аптеки (паттерн Promo).
  const onRowClick = (p: PharmacyDto) => navigate(`/pharmacies/${p.id}`)

  const handleCreate = (req: CreatePharmacyRequest) => {
    createPharmacy.mutate(req, {
      onSuccess: (created) => {
        setCreateOpen(false)
        navigate(`/pharmacies/${created.id}`)
      },
      onError: (e) => toast.push(`${t('phf.createErr')}: ${describeError(e)}`),
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('page.pharmacies.title')}
        subtitle={t('page.pharmacies.subtitle')}
        actions={
          <Button
            variant="primary"
            leading={<IconPlus size={14} />}
            onClick={() => setCreateOpen(true)}
            data-testid="pharmacy-create-btn"
          >
            {t('phf.new')}
          </Button>
        }
      />

      <CreatePharmacyModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
        chains={chains}
        pending={createPharmacy.isPending}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <Metric
          label={t('ph.mTotal')}
          value={formatNum(counts.all)}
          accent="ink"
          icon={<IconPharmacy size={18} />}
        />
        <Metric
          label={t('ph.tabPilot')}
          value={formatNum(counts.pilot)}
          accent="green"
          icon={<IconShield size={18} />}
          sub={t('ph.fromChains', { n: chains.filter((c) => c.group === 'pilot').length })}
        />
        <Metric label={t('ph.tabControl')} value={formatNum(counts.control)} accent="blue" />
        <Metric
          label={t('ph.mRolled')}
          value={formatNum(counts.rolled)}
          accent="purple"
          icon={<IconLift size={18} />}
        />
      </div>

      <div className="card flex min-h-[480px] flex-col">
        <div className="hairline flex flex-wrap items-center gap-3 border-b px-3 py-3 sm:px-5">
          <div className="w-full overflow-x-auto sm:w-auto">
            <Tabs<PhTab> items={tabs} value={tab} onChange={setTab} />
          </div>
          <div className="w-full sm:w-[340px]">
            <SearchInput
              value={q}
              onChange={setQ}
              placeholder={t('ph.search')}
              className="!h-9 !w-full"
            />
          </div>
          <Button variant="outline" onClick={() => refetch()}>
            {t('ph.refresh')}
          </Button>
        </div>
        <p className="hairline border-b px-3 py-3 text-xs text-ink-500 sm:px-5">
          {t('ph.inventoryHint')} {t('ph.devicesHint')}
        </p>

        {showWarningBanner && (
          <div className="hairline border-b bg-accent-warning/10 px-5 py-2 text-[12px] font-semibold text-ink-700">
            {t('common.staleWarn', { e: describeError(error) })}{' '}
            <button
              type="button"
              onClick={() => refetch()}
              className="font-bold text-brand-green-700 underline"
            >
              {t('common.retry')}
            </button>
          </div>
        )}

        <div className="scrollbar-thin flex-1 overflow-auto">
          {isLoading && !hasData ? (
            <Empty
              title={t('ph.loading')}
              body={t('common.connecting')}
              icon={<IconPharmacy size={26} />}
            />
          ) : showFullError ? (
            <Empty
              title={t('common.loadFailed')}
              body={describeError(error)}
              icon={<IconPharmacy size={26} />}
              action={<Button onClick={() => refetch()}>{t('common.retry')}</Button>}
            />
          ) : filtered.length === 0 ? (
            <Empty
              title={q || tab !== 'all' ? t('common.notFound') : t('ph.empty')}
              body={q || tab !== 'all' ? t('common.notFoundBody') : t('ph.emptyBody')}
              icon={<IconPharmacy size={26} />}
            />
          ) : mobileList ? (
            <div className="divide-y divide-ink-100" role="list" aria-label="Аптеки">
              {filtered.map((p) => (
                <article key={p.id} role="listitem">
                  <button
                    type="button"
                    onClick={() => onRowClick(p)}
                    className="w-full space-y-3 p-4 text-left transition hover:bg-paper-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green-400"
                    data-testid={`pharmacy-card-${p.id}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-extrabold leading-snug text-ink-900">{p.name}</p>
                        <p className="mt-1 text-xs text-ink-500">
                          {[p.city, p.addr].filter(Boolean).join(' · ') || 'Адрес не указан'}
                        </p>
                      </div>
                      <span
                        className={`chip flex-none ${
                          !p.active
                            ? 'chip-ink'
                            : p.group === 'pilot'
                              ? 'chip-green'
                              : p.group === 'control'
                                ? 'chip-blue'
                                : 'chip-amber'
                        }`}
                      >
                        {!p.active
                          ? t('ph.inactive')
                          : p.group === 'pilot'
                            ? t('ph.gPilot')
                            : p.group === 'control'
                              ? t('ph.gControl')
                              : t('ph.gRolled')}
                      </span>
                    </div>
                    <div className="rounded-md border border-ink-100 bg-paper px-3 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-ink-400">
                        {t('ph.thPosmId')}
                      </p>
                      <p className="num mt-1 break-all text-xs font-extrabold text-ink-700">
                        {p.id}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                      <div>
                        <dt className="text-xs text-ink-500">{t('ph.thInventoryDevices')}</dt>
                        <dd className="mt-0.5"><PharmacyInventoryCount pharmacy={p} /></dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-500">{t('ph.thDevices')}</dt>
                        <dd className="mt-0.5"><PharmacyDeviceCount pharmacy={p} /></dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-500">{t('ph.thChain')}</dt>
                        <dd className="mt-0.5 font-semibold text-ink-800">{p.chainName}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-500">{t('ph.thPharm')}</dt>
                        <dd className="num mt-0.5 font-semibold text-ink-800">{p.pharmacists}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-500">{t('ph.thReceipts')}</dt>
                        <dd className="num mt-0.5 font-semibold text-ink-800">
                          {formatNum(p.receipts30d)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-ink-500">{t('ph.thGmv')}</dt>
                        <dd className="num mt-0.5 font-semibold text-ink-800">
                          {p.gmv30d == null ? '—' : formatKzt(p.gmv30d)}
                        </dd>
                      </div>
                    </dl>
                    <p className="text-sm font-extrabold text-brand-green-700">
                      Lift: {p.liftPct > 0 ? `+${p.liftPct.toFixed(1)}%` : '—'}
                    </p>
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div
              role="region"
              aria-label="Таблица аптек"
              tabIndex={0}
              className="scrollbar-thin max-w-full overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-green-400"
            >
              <table
                className="w-full min-w-[1460px] table-fixed text-[13px]"
                data-testid="pharmacies-table"
              >
                {/* The name takes what is left: 1460 − 1180 = 280 px at least. A fixed-layout table gives a percentage
                    column nothing once the fixed ones fill it (02.12.2026: names were invisible on 1536 px). */}
                <colgroup>
                  <col />
                  <col className="w-[150px]" />
                  <col className="w-[160px]" />
                  <col className="w-[155px]" />
                  <col className="w-[130px]" />
                  <col className="w-[70px]" />
                  <col className="w-[115px]" />
                  <col className="w-[105px]" />
                  <col className="w-[105px]" />
                  <col className="w-[115px]" />
                  <col className="w-[75px]" />
                </colgroup>
                <thead className="hairline border-b">
                  <tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-ink-500">
                    <th className="px-5 py-2.5 align-middle">{t('ph.thName')}</th>
                    <th className="px-3 py-2.5 align-middle">{t('ph.thPosmId')}</th>
                    <th className="px-3 py-2.5 align-middle">{t('ph.thChain')}</th>
                    <th className="px-3 py-2.5 align-middle">{t('ph.thCity')}</th>
                    <th className="px-3 py-2.5 align-middle">{t('ph.thGroup')}</th>
                    <th className="px-3 py-2.5 text-right align-middle">{t('ph.thPharm')}</th>
                    <th className="px-3 py-2.5 text-right align-middle">{t('ph.thInventoryDevices')}</th>
                    <th className="px-3 py-2.5 text-right align-middle">{t('ph.thDevices')}</th>
                    <th className="px-3 py-2.5 text-right align-middle">{t('ph.thReceipts')}</th>
                    <th className="px-3 py-2.5 text-right align-middle">{t('ph.thGmv')}</th>
                    <th className="px-5 py-2.5 text-right align-middle">{t('ph.thLift')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {filtered.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onRowClick(p)}
                      className="cursor-pointer hover:bg-paper-hover"
                      data-testid={`pharmacy-row-${p.id}`}
                    >
                      <td className="min-w-0 px-5 py-2.5 align-middle">
                        <div className="line-clamp-2 font-extrabold leading-snug text-ink-900">
                          {p.name}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-ink-500">{p.addr}</div>
                      </td>
                      <td className="min-w-0 px-3 py-2.5 align-middle">
                        <span
                          className="num block w-full select-text truncate rounded-md border border-ink-100 bg-paper px-2.5 py-1.5 text-[11px] font-extrabold leading-none text-ink-700"
                          title={`${p.id} — ${t('ph.posmIdHint')}`}
                          data-testid={`pharmacy-posm-id-${p.id}`}
                        >
                          {p.id}
                        </span>
                      </td>
                      <td className="truncate px-3 py-2.5 align-middle text-ink-700">
                        {p.chainName}
                      </td>
                      <td className="truncate px-3 py-2.5 align-middle text-ink-700">{p.city}</td>
                      <td className="px-3 py-2.5 align-middle">
                        <span
                          className={`chip ${
                            !p.active
                              ? 'chip-ink'
                              : p.group === 'pilot'
                                ? 'chip-green'
                                : p.group === 'control'
                                  ? 'chip-blue'
                                  : 'chip-amber'
                          }`}
                        >
                          <span
                            className="chip-dot"
                            style={{
                              background: !p.active
                                ? '#9D9388' // тёплый ink-400
                                : p.group === 'pilot'
                                  ? '#D97757' // коралл-PRIMARY
                                  : p.group === 'control'
                                    ? '#BE5A38' // коралл-акцент
                                    : '#F1B416',
                            }}
                          />
                          {!p.active
                            ? t('ph.inactive')
                            : p.group === 'pilot'
                              ? t('ph.gPilot')
                              : p.group === 'control'
                                ? t('ph.gControl')
                                : t('ph.gRolled')}
                        </span>
                      </td>
                      <td className="num px-3 py-2.5 text-right align-middle">{p.pharmacists}</td>
                      <td className="px-3 py-2.5 text-right align-middle">
                        <PharmacyInventoryCount pharmacy={p} />
                      </td>
                      <td className="px-3 py-2.5 text-right align-middle">
                        <PharmacyDeviceCount pharmacy={p} />
                      </td>
                      <td className="num px-3 py-2.5 text-right align-middle">
                        {formatNum(p.receipts30d)}
                      </td>
                      <td className="num px-3 py-2.5 text-right align-middle">
                        {p.gmv30d == null ? '—' : formatKzt(p.gmv30d)}
                      </td>
                      <td
                        className={`num px-5 py-2.5 text-right align-middle font-extrabold ${
                          p.liftPct > 0 ? 'text-brand-green-700' : 'text-ink-400'
                        }`}
                      >
                        {p.liftPct > 0 ? `+${p.liftPct.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function PharmacyInventoryCount({ pharmacy }: { pharmacy: PharmacyDto }) {
  const t = useT()
  const updatedAt = pharmacy.inventoryUpdatedAt ? new Date(pharmacy.inventoryUpdatedAt) : null
  return (
    <div data-testid={`pharmacy-inventory-${pharmacy.id}`} title={pharmacy.inventorySource ?? undefined}>
      <span className="num font-semibold text-ink-800">
        {pharmacy.inventoryDeviceCount == null ? t('ph.inventoryUnknown') : formatNum(pharmacy.inventoryDeviceCount)}
      </span>
      {pharmacy.inventoryDeviceCount != null && updatedAt && Number.isFinite(updatedAt.getTime()) && (
        <span className="mt-0.5 block text-xs text-ink-500">
          {t('ph.inventoryAsOf', { date: updatedAt.toLocaleDateString('ru-RU', { timeZone: 'Asia/Almaty' }) })}
        </span>
      )}
    </div>
  )
}

function PharmacyDeviceCount({ pharmacy }: { pharmacy: PharmacyDto }) {
  const t = useT()
  return (
    <div data-testid={`pharmacy-devices-${pharmacy.id}`}>
      <span className="num font-semibold text-ink-800">
        {pharmacy.registeredDeviceCount == null
          ? t('ph.devicesUnavailable')
          : formatNum(pharmacy.registeredDeviceCount)}
      </span>
      {pharmacy.onlineDeviceCount != null && (
        <span
          className="mt-0.5 block text-xs text-ink-500"
          title={pharmacy.deviceOnlineWindowSeconds == null ? undefined :
            t('ph.devicesWindow', { n: pharmacy.deviceOnlineWindowSeconds })}
        >
          {t('ph.devicesOnline', { n: pharmacy.onlineDeviceCount })}
        </span>
      )}
    </div>
  )
}

function useNarrowPharmacyList() {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const media = window.matchMedia('(max-width: 767px)')
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return matches
}
