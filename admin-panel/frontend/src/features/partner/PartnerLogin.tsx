import { useState, type FormEvent } from 'react'
import { AlertCircle, Eye, EyeOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/ui'
import { AuthField } from '@/features/auth/AuthField'
import { Logo } from '@/layout/Logo'
import { PartnerApiError, signIn } from './partner-api'

export function PartnerLogin({ ended, onSignedIn }: { ended: boolean; onSignedIn: (token: string) => void }) {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!login.trim() || !password) {
      setError('Введите логин и пароль')
      return
    }
    setBusy(true)
    setError('')
    try {
      onSignedIn(await signIn(login, password))
    } catch (reason) {
      setError(reason instanceof PartnerApiError ? reason.message : 'Не получилось войти. Попробуйте ещё раз')
      setBusy(false)
    }
  }

  return (
    <main className="admin-auth flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <div className="card w-full max-w-[420px] p-6 sm:p-8">
        <span className="sidebar-bg mb-5 flex h-11 w-11 items-center justify-center rounded-lg">
          <Logo size={28} />
        </span>
        <h1 className="text-[26px] font-bold tracking-[-0.02em] text-ink-900">Кабинет курса</h1>
        <p className="mt-2 text-[14px] leading-6 text-ink-500">
          Результаты вашего курса в ePharm: кто его проходит и как
        </p>
        <form className="mt-6 flex flex-col gap-4" aria-label="Вход в кабинет курса" noValidate onSubmit={submit}>
          {ended && !error && (
            <p role="status" className="rounded-lg bg-paper-hover p-3 text-[13px] font-semibold text-ink-700">
              Вход закончился, войдите ещё раз
            </p>
          )}
          <AuthField
            label="Логин"
            value={login}
            onChange={(event) => setLogin(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            disabled={busy}
          />
          <AuthField
            label="Пароль"
            type={shown ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            autoCapitalize="none"
            disabled={busy}
            action={
              <button
                type="button"
                className="btn btn-ghost btn-icon h-11 w-11"
                aria-label={shown ? 'Скрыть символы' : 'Показать символы'}
                aria-pressed={shown}
                onClick={() => setShown((current) => !current)}
              >
                {shown ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            }
          />
          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg bg-surface-danger px-3 py-2.5 text-[13px] font-semibold text-surface-danger-strong"
            >
              <AlertCircle size={16} aria-hidden="true" className="mt-px shrink-0" />
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="h-12 w-full justify-center" disabled={busy}>
            {busy ? 'Входим…' : 'Войти'}
          </Button>
        </form>
        <p className="mt-6 text-[13px] leading-5 text-ink-500">
          Логин и пароль выдаёт менеджер ИНКАР.{' '}
          <Link to="/partner/demo" className="font-semibold text-ink-900 underline underline-offset-2">
            Посмотреть пример кабинета
          </Link>
        </p>
      </div>
    </main>
  )
}
