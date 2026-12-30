import { useState, type FormEvent } from 'react'
import { Button, Field, Input, Modal, Select } from '@/ui'
import type { TrainingProgramDto } from '@/lib/api-types'
import { describeError } from '@/lib/describeError'
import {
  useCloseCourse,
  useCreatePartner,
  useOpenCourse,
  usePartnerAccesses,
  useRenewPartnerPassword,
  type PartnerAccess,
  type PartnerPassword,
} from './partner-access-api'

const NEW = 'new'
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9._-]{2,63}$/

/** What goes to the client: the address, the login and the password, ready to paste. */
function invitation({ partner, password }: PartnerPassword): string {
  return `${window.location.origin}/partner\nЛогин: ${partner.login}\nПароль: ${password}`
}

/** «Доступ клиенту»: a login for the course's owner. They see this course and its results, and change nothing. */
export function PartnerAccessModal({ program, onClose }: { program: TrainingProgramDto; onClose: () => void }) {
  const accesses = usePartnerAccesses()
  const create = useCreatePartner()
  const renew = useRenewPartnerPassword()
  const open = useOpenCourse()
  const close = useCloseCourse()
  const [made, setMade] = useState<PartnerPassword | null>(null)
  const [who, setWho] = useState(NEW)
  const [company, setCompany] = useState(program.manufacturer)
  const [login, setLogin] = useState('')
  const [problem, setProblem] = useState('')
  const [asking, setAsking] = useState<{ id: string; what: 'password' | 'close' } | null>(null)

  const all = accesses.data ?? []
  const here = all.filter((access) => access.programIds.includes(program.id))
  const others = all.filter((access) => !access.programIds.includes(program.id))
  const chosen = others.find((access) => access.id === who)
  const busy = create.isPending || renew.isPending || open.isPending || close.isPending
  const failure = create.error ?? renew.error ?? open.error ?? close.error

  const reset = () => {
    for (const change of [create, renew, open, close]) change.reset()
    setProblem('')
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    reset()
    if (chosen) {
      open.mutate({ id: chosen.id, programId: program.id }, { onSuccess: () => setWho(NEW) })
      return
    }
    if (!company.trim()) return setProblem('Напишите компанию')
    if (!LOGIN.test(login.trim())) return setProblem('Логин: от 3 латинских букв, цифр, точек или дефисов')
    create.mutate(
      { company: company.trim(), login: login.trim(), programId: program.id },
      {
        onSuccess: (result) => {
          setMade(result)
          setLogin('')
        },
      },
    )
  }
  const confirm = (access: PartnerAccess) => {
    if (!asking) return
    reset()
    setMade(null)
    const done = { onSettled: () => setAsking(null) }
    if (asking.what === 'close') close.mutate({ id: access.id, programId: program.id }, done)
    else renew.mutate(access.id, { ...done, onSuccess: setMade })
  }

  return (
    <Modal open onClose={onClose} title="Доступ клиенту" subtitle={program.name} width={560}>
      <div className="flex flex-col gap-5">
        <p className="text-[13px] leading-5 text-ink-600">
          Клиент входит на <b className="break-all">{window.location.host}/partner</b> и видит этот курс и его результаты:
          без правок и без имён фармацевтов.
        </p>

        {made && <Made made={made} />}

        {accesses.isError && !accesses.data ? (
          <p role="alert" className="text-[13px] font-semibold text-surface-danger-strong">
            {describeError(accesses.error)}
          </p>
        ) : (
          here.length > 0 && (
            <ul className="border-t border-ink-100" aria-label="У кого есть доступ">
              {here.map((access) => (
                <li key={access.id} className="border-b border-ink-100 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="break-words text-[14px] font-bold text-ink-900">{access.company}</div>
                      <div className="text-[12.5px] text-ink-500">
                        Логин {access.login} · {access.lastSeenAt ? `заходили ${when(access.lastSeenAt)}` : 'ещё не заходили'}
                      </div>
                    </div>
                    {asking?.id !== access.id && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking({ id: access.id, what: 'password' })}>
                          Новый пароль
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking({ id: access.id, what: 'close' })}>
                          Закрыть
                        </Button>
                      </div>
                    )}
                  </div>
                  {asking?.id === access.id && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-700">
                      <span className="min-w-0 flex-1 basis-56">
                        {asking.what === 'close'
                          ? 'Клиент больше не увидит этот курс. Открыть его можно будет снова'
                          : 'Старый пароль перестанет работать, клиенту нужно будет войти заново'}
                      </span>
                      <Button size="sm" disabled={busy} onClick={() => confirm(access)}>
                        {asking.what === 'close' ? 'Закрыть доступ' : 'Сделать новый пароль'}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(null)}>
                        Отмена
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        )}

        <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
          <h3 className="text-[14px] font-bold text-ink-900">Дать доступ</h3>
          {others.length > 0 && (
            <Select
              ariaLabel="Кому"
              value={who}
              onChange={setWho}
              options={[
                { value: NEW, label: 'Новый клиент' },
                ...others.map((access) => ({ value: access.id, label: `${access.company} (${access.login})` })),
              ]}
            />
          )}
          {!chosen && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Компания">
                <Input aria-label="Компания" value={company} maxLength={160} onChange={(event) => setCompany(event.target.value)} />
              </Field>
              <Field label="Логин">
                <Input
                  aria-label="Логин"
                  value={login}
                  maxLength={64}
                  placeholder="например, santo"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => setLogin(event.target.value)}
                />
              </Field>
            </div>
          )}
          {(problem || failure) && (
            <p role="alert" className="text-[13px] font-semibold text-surface-danger-strong">
              {problem || describeError(failure)}
            </p>
          )}
          <Button type="submit" className="self-start" disabled={busy || accesses.isLoading}>
            {chosen ? 'Открыть этот курс' : 'Создать логин и пароль'}
          </Button>
        </form>
      </div>
    </Modal>
  )
}

function Made({ made }: { made: PartnerPassword }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invitation(made))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="rounded-xl bg-paper-input p-4" role="status">
      <p className="text-[13px] font-bold text-ink-900">Доступ для «{made.partner.company}» готов, отправьте его клиенту</p>
      <pre className="mt-2 select-all whitespace-pre-wrap break-all font-mono text-[13px] leading-6 text-ink-900">{invitation(made)}</pre>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => void copy()}>
          {copied ? 'Скопировано' : 'Скопировать'}
        </Button>
        <span className="text-[12.5px] text-ink-500">
          {copied === false ? 'Не скопировалось, выделите текст сами' : 'Пароль показываем один раз'}
        </span>
      </div>
    </div>
  )
}

function when(at: string): string {
  return new Date(at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
}
