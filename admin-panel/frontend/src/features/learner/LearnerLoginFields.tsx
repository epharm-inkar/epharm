import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { MIN_PASSWORD_LENGTH, loginIdProblem, passwordProblem } from './login-identifier'

/**
 * Sign-in fields of the pharmacist cabinet (redesign 17.12.2026).
 *
 * The label sits inside the 56 px field and moves up when the field has focus or a value. A problem shows
 * only after the pharmacist leaves a field they typed in (blur), and goes away as soon as the value is
 * right, while they are still typing. An untouched empty field shows nothing.
 */

type Translate = (source: string, values?: Record<string, string | number>) => string

/** Shows a field problem after blur and hides it once the value is fixed. */
function useBlurProblem(value: string, check: (value: string) => string) {
  const [left, setLeft] = useState(false)
  const problem = check(value)
  return {
    problem: left ? problem : '',
    onBlur: () => setLeft(true),
  }
}

export function LoginIdField({
  label,
  hint,
  value,
  onChange,
  t,
}: {
  label: string
  hint: string
  value: string
  onChange: (value: string) => void
  t: Translate
}) {
  const id = useId()
  const { problem, onBlur } = useBlurProblem(value, loginIdProblem)
  return (
    <div>
      <div className="learner-field">
        <input
          id={id}
          className="learner-field-input font-mono tracking-[0.04em]"
          inputMode="tel"
          autoComplete="username"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          placeholder=" "
          maxLength={24}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-note`}
          autoFocus
          required
        />
        <label htmlFor={id} className="learner-field-label">
          {label}
        </label>
      </div>
      <p id={`${id}-note`} className={problem ? 'learner-field-error' : 'learner-field-hint'}>
        {problem ? t(problem) : hint}
      </p>
    </div>
  )
}

export function PasswordField({
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  t,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  visible: boolean
  onToggle: () => void
  autoComplete: string
  t: Translate
}) {
  const id = useId()
  const { problem, onBlur } = useBlurProblem(value, passwordProblem)
  return (
    <div>
      <div className="learner-field">
        <input
          id={id}
          className="learner-field-input has-action"
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          placeholder=" "
          minLength={autoComplete === 'current-password' ? MIN_PASSWORD_LENGTH : 8}
          maxLength={128}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? `${id}-note` : undefined}
          required
        />
        <label htmlFor={id} className="learner-field-label">
          {label}
        </label>
        <button
          type="button"
          className="learner-field-action"
          onClick={onToggle}
          aria-label={visible ? t('Скрыть пароль') : t('Показать пароль')}
        >
          {visible ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
      {problem && (
        <p id={`${id}-note`} className="learner-field-error">
          {t(problem)}
        </p>
      )}
    </div>
  )
}
