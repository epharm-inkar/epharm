import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { Button, Empty, Select, Tabs } from '@/ui'
import { Logo } from '@/layout/Logo'
import { saveReport } from '@/features/reports/ledgerReports'
import {
  keepSession,
  keptSession,
  PartnerApiError,
  serverSource,
  signOut,
  type PartnerSource,
} from './partner-api'
import { PartnerCourse } from './PartnerCourse'
import { PartnerLogin } from './PartnerLogin'
import { PartnerResults } from './PartnerResults'

const REFRESH_MS = 60_000
type Tab = 'results' | 'course'
const TABS: { value: Tab; label: string }[] = [
  { value: 'results', label: 'Результаты' },
  { value: 'course', label: 'Курс' },
]

/** /partner: the sign-in of a course's owner, then their cabinet. */
export default function PartnerPage() {
  const client = useQueryClient()
  const [token, setToken] = useState(keptSession)
  const [ended, setEnded] = useState(false)
  const source = useMemo(() => (token ? serverSource(token) : null), [token])
  const leave = useCallback(
    (expired: boolean) => {
      keepSession(null)
      client.removeQueries({ queryKey: ['partner'] })
      setEnded(expired)
      setToken(null)
    },
    [client],
  )
  if (!source || !token)
    return (
      <PartnerLogin
        ended={ended}
        onSignedIn={(next) => {
          keepSession(next)
          setToken(next)
        }}
      />
    )
  return (
    <PartnerCabinet
      source={source}
      onExpired={() => leave(true)}
      onSignOut={() => {
        void signOut(token)
        leave(false)
      }}
    />
  )
}

export function PartnerCabinet({
  source,
  example = false,
  onExpired,
  onSignOut,
}: {
  source: PartnerSource
  example?: boolean
  onExpired?: () => void
  onSignOut?: () => void
}) {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'course' ? 'course' : 'results'
  // Another course must not show the figures of the one before it.
  const fresh = { placeholderData: undefined }
  const me = useQuery({ queryKey: ['partner', source.key, 'me'], queryFn: source.me, ...fresh })
  const courses = me.data?.courses ?? []
  const course = courses.find((item) => item.programId === params.get('course')) ?? courses[0]
  const id = course?.programId ?? ''
  const report = useQuery({
    queryKey: ['partner', source.key, 'report', id],
    queryFn: () => source.report(id),
    enabled: !!id,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    ...fresh,
  })
  const content = useQuery({
    queryKey: ['partner', source.key, 'content', id],
    queryFn: () => source.content(id),
    enabled: !!id && tab === 'course',
    ...fresh,
  })
  const expired = [me.error, report.error, content.error].some(
    (error) => error instanceof PartnerApiError && error.status === 401,
  )
  useEffect(() => {
    if (expired) onExpired?.()
  }, [expired, onExpired])
  useEffect(() => {
    const before = document.title
    document.title = 'Кабинет курса ePharm'
    return () => {
      document.title = before
    }
  }, [])

  const change = (next: Record<string, string>) => {
    const query = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) query.set(key, value)
    setParams(query, { replace: true })
  }
  const current = tab === 'results' ? report : content

  return (
    <div className="admin-auth min-h-screen bg-paper">
      <header className="sidebar-bg text-white">
        <div className="mx-auto flex max-w-[1180px] items-center gap-3 px-4 py-3 sm:px-6">
          <Logo size={28} />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] leading-4 text-white/70">Кабинет курса ePharm</div>
            <div className="truncate text-[15px] font-bold">{me.data?.company ?? ' '}</div>
          </div>
          {onSignOut && (
            <button
              type="button"
              className="min-h-11 rounded-lg px-3 text-[13px] font-semibold text-white/85 hover:bg-white/10 hover:text-white"
              onClick={onSignOut}
            >
              Выйти
            </button>
          )}
        </div>
      </header>
      {example && (
        <p className="bg-surface-warning px-4 py-2 text-center text-[13px] font-semibold text-surface-warning-strong">
          Это пример: курс, аптеки и цифры придуманы
        </p>
      )}
      <main className="mx-auto flex max-w-[1180px] flex-col gap-4 px-4 py-5 sm:px-6 sm:py-7">
        {me.isError && !me.data ? (
          <Failure error={me.error} onRetry={() => void me.refetch()} />
        ) : me.isSuccess && !course ? (
          <Empty title="Курсов пока нет" body="Напишите своему менеджеру в ИНКАР, он откроет доступ к курсу" />
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0 flex-1 basis-72">
                {courses.length > 1 && (
                  <Select
                    className="mb-3 max-w-[420px]"
                    ariaLabel="Курс"
                    value={id}
                    onChange={(value) => change({ course: value })}
                    options={courses.map((item) => ({ value: item.programId, label: item.title }))}
                  />
                )}
                <h1 className="break-words text-[24px] font-extrabold leading-8 tracking-[-0.015em] text-ink-900">
                  {course?.title ?? 'Загружаем…'}
                </h1>
                <p className="mt-1 text-[13px] text-ink-500" role="status">
                  <Freshness at={report.data?.generatedAt} failed={report.isError && !!report.data} />
                </p>
              </div>
              {source.file && report.data && <Download key={id} read={source.file} id={id} />}
            </div>
            <Tabs items={TABS} value={tab} onChange={(value) => change({ tab: value })} />
            {current.isError && !current.data ? (
              <Failure error={current.error} onRetry={() => void current.refetch()} />
            ) : tab === 'results' ? (
              report.data ? <PartnerResults report={report.data} /> : <Loading />
            ) : content.data ? (
              <PartnerCourse key={content.data.id} course={content.data} />
            ) : (
              <Loading />
            )}
          </>
        )}
      </main>
    </div>
  )
}

function Freshness({ at, failed }: { at?: string; failed: boolean }) {
  if (!at) return <>Загружаем цифры…</>
  const time = new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  return failed ? <>Нет связи, показаны цифры на {time}</> : <>Цифры на {time}, обновляются сами каждую минуту</>
}

function Loading() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Загружаем">
      <div className="card h-56 animate-pulse bg-paper-input" />
      <div className="card h-72 animate-pulse bg-paper-input" />
    </div>
  )
}

function Failure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Empty
      title="Не получилось загрузить"
      body={error instanceof PartnerApiError ? error.message : 'Попробуйте ещё раз через минуту'}
      action={<Button onClick={onRetry}>Повторить</Button>}
    />
  )
}

function Download({ read, id }: { read: (id: string) => Promise<Blob>; id: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    setBusy(true)
    setError('')
    try {
      saveReport(await read(id), 'epharm-kurs.xlsx')
    } catch (reason) {
      setError(reason instanceof PartnerApiError ? reason.message : 'Файл не скачался, попробуйте ещё раз')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button variant="outline" disabled={busy} onClick={() => void load()}>
        {busy ? 'Готовим файл…' : 'Скачать Excel'}
      </Button>
      {error && (
        <p role="alert" className="text-[12.5px] font-semibold text-surface-danger-strong">
          {error}
        </p>
      )}
    </div>
  )
}
