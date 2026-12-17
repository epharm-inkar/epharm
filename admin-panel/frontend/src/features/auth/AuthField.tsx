// AuthField: a 56 px sign-in field with the label inside it (admin redesign, 17.12.2026).
// The label floats up when the field has focus or text; a problem shows under the field.

import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'

interface AuthFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'placeholder' | 'id'> {
  label: string
  /** Shown under the field and marks it invalid; empty means no problem. */
  problem?: string
  /** A button inside the field on the right, e.g. show/hide the password. */
  action?: ReactNode
}

export function AuthField({ label, problem, action, className = '', ...input }: AuthFieldProps) {
  const id = useId()
  const problemId = `${id}-problem`
  return (
    <div className={`auth-field ${className}`}>
      <div className="relative">
        <input
          {...input}
          id={id}
          placeholder=" "
          className={`auth-field-input ${action ? 'pr-14' : ''}`}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? problemId : undefined}
        />
        <label htmlFor={id} className="auth-field-label">
          {label}
        </label>
        {action && <span className="auth-field-action">{action}</span>}
      </div>
      {problem && (
        <p id={problemId} className="auth-field-problem">
          <AlertCircle size={14} aria-hidden="true" className="shrink-0" />
          {problem}
        </p>
      )}
    </div>
  )
}
