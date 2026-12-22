// LoginPage — экран входа админа.
// Two columns on a computer (brand panel + form), the form alone on a phone; outside AppShell.
// Async submit — реально дёргает backend через store.login() → POST /api/admin/auth/login.

import { useState, type FormEvent } from 'react'
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@/ui'
import { AuthField } from './AuthField'
import { Logo } from '@/layout/Logo'
import { useUiStore } from '@/app/store'
import { useT } from '@/i18n'
import { WinterScene } from '@/features/season/WinterScene'
import { newYearSeason } from '@/features/season/newYear'

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT()
  const login = useUiStore((s) => s.login)
  const passwordChangedNotice = useUiStore((s) => s.passwordChangedNotice)
  const sessionExpiredNotice = useUiStore((s) => s.sessionExpiredNotice)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  // A field's problem shows once the person has left it with text in it, or after a submit.
  const [emailChecked, setEmailChecked] = useState(false)
  const [passwordChecked, setPasswordChecked] = useState(false)

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setEmailChecked(true)
    setPasswordChecked(true)

    if (!email.trim() || !password) {
      setError('Заполните email и пароль')
      return
    }
    if (!email.includes('@')) {
      setError('Неверный формат email')
      return
    }

    setSubmitting(true)
    try {
      const result = await login(email, password)
      if (result.ok) {
        const from = location.state?.from as
          { pathname?: unknown; search?: unknown; hash?: unknown } | undefined
        const pathname = typeof from?.pathname === 'string' ? from.pathname : ''
        const target =
          pathname.startsWith('/') && !pathname.startsWith('//') && pathname !== '/login'
            ? `${pathname}${typeof from?.search === 'string' ? from.search : ''}${
                typeof from?.hash === 'string' ? from.hash : ''
              }`
            : '/'
        navigate(target, { replace: true })
      } else if (result.code === 'INVALID_CREDENTIALS') {
        setError('Неверный email или пароль')
      } else if (result.code === 'NETWORK') {
        setError('Сервер недоступен — проверьте соединение или backend')
      } else {
        setError('Не удалось войти — попробуйте ещё раз')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const emailProblem = emailChecked ? emailProblemOf(email) : ''
  const passwordProblem = passwordChecked && !password ? 'Введите пароль' : ''

  return (
    <div className="admin-auth grid min-h-screen bg-paper-card lg:grid-cols-[minmax(400px,0.85fr)_minmax(560px,1.15fr)]">
      <section className="sidebar-bg relative isolate hidden min-h-screen flex-col justify-between overflow-hidden px-12 py-10 text-white lg:flex">
        {newYearSeason() && <WinterScene className="-z-10 [--ny-scene-height:42%]" />}
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/10">
            <Logo size={28} />
          </span>
          <div>
            <div className="text-[22px] font-bold tracking-[-0.02em]">ePharm</div>
            <div className="text-[12px] font-semibold text-white/60">
              Фармацевтическая операционная
            </div>
          </div>
        </div>

        <div className="max-w-[460px]">
          <h1 className="text-[34px] font-bold leading-[1.15] tracking-[-0.025em]">
            Обучение и управление аптечной сетью
          </h1>
          <p className="mt-4 text-[15px] leading-7 text-white/70">
            Назначайте обучение, контролируйте прогресс фармацевтов и работайте с данными сети в
            одном защищённом пространстве.
          </p>
        </div>

        <div className="text-[12px] font-semibold text-white/45">
          {/* The snow of the winter scene is white: the line would be unreadable on it. */}
          {!newYearSeason() && 'ePharm Console · защищённый доступ'}
        </div>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-8 lg:px-12 lg:py-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-8">
            <span className="mb-6 flex h-11 w-11 items-center justify-center sidebar-bg rounded-lg lg:hidden">
              <Logo size={28} />
            </span>
            <div className="text-[28px] font-bold tracking-[-0.02em] text-ink-900">
              Вход в ePharm
            </div>
            <div className="mt-2 text-[14px] font-medium text-ink-500">
              Вход для HQ Inkar и категорийной команды
            </div>
          </div>

          <form
            onSubmit={onSubmit}
            className="flex flex-col gap-4"
            aria-label="Форма входа"
            noValidate
          >
            {passwordChangedNotice && (
              <p
                role="status"
                className="rounded-lg bg-paper-hover p-3 text-sm font-semibold text-ink-700"
              >
                {t('account.passwordChanged')}
              </p>
            )}
            {sessionExpiredNotice && (
              <p
                role="status"
                className="rounded-lg bg-paper-hover p-3 text-sm font-semibold text-ink-700"
              >
                Сессия истекла. Войдите снова — после входа мы вернём вас на предыдущую страницу.
              </p>
            )}
            <AuthField
              label="Email"
              type="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setEmailChecked(email.trim() !== '')}
              autoComplete="username"
              autoFocus
              disabled={submitting}
              problem={emailProblem}
            />

            <AuthField
              label="Пароль"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={submitting}
              problem={passwordProblem}
              action={
                <button
                  type="button"
                  className="btn btn-ghost btn-icon h-11 w-11"
                  aria-label={showPassword ? 'Скрыть символы' : 'Показать символы'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((shown) => !shown)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
            />

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg bg-surface-danger px-3 py-2.5 text-[13px] font-semibold text-surface-danger-strong"
              >
                <AlertCircle size={16} aria-hidden="true" className="mt-px shrink-0" />
                {error}
              </div>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="mt-1 h-12 w-full justify-center"
            >
              {submitting && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
              {submitting ? 'Входим…' : 'Войти'}
            </Button>
          </form>
          <p className="mt-6 text-[12px] leading-5 text-ink-400">
            Доступ предоставляется администратором системы. Все действия фиксируются в журнале
            безопасности.
          </p>
        </div>
      </section>
    </div>
  )
}

/** The email problem shown after the field is left: empty while the address looks right. */
function emailProblemOf(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return 'Введите email'
  return trimmed.includes('@') ? '' : 'Проверьте email: нужен вид name@inkar.kz'
}
