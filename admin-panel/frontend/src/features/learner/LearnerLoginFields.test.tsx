import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginIdField, PasswordField } from './LearnerLoginFields'
import { loginIdProblem, passwordProblem } from './login-identifier'

const t = (source: string) => source

function Form() {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  return (
    <form>
      <LoginIdField
        label="ИИН или номер телефона"
        hint="ИИН или +7 7XX XXX XX XX"
        value={login}
        onChange={setLogin}
        t={t}
      />
      <PasswordField
        label="Пароль"
        value={password}
        onChange={setPassword}
        visible={visible}
        onToggle={() => setVisible((current) => !current)}
        autoComplete="current-password"
        t={t}
      />
    </form>
  )
}

describe('sign-in field rules', () => {
  it('accepts an IIN, a phone or nothing yet, and names what is wrong otherwise', () => {
    expect(loginIdProblem('')).toBe('')
    expect(loginIdProblem('950101400123')).toBe('')
    expect(loginIdProblem('+7 747 079 93 53')).toBe('')
    expect(loginIdProblem('8 747 079 93 53')).toBe('')
    expect(loginIdProblem('95010140012')).toMatch(/12 цифр ИИН/)
    expect(loginIdProblem('+7 747')).toMatch(/12 цифр ИИН/)
  })

  it('asks for four password characters only once something is typed', () => {
    expect(passwordProblem('')).toBe('')
    expect(passwordProblem('abc')).toBe('Пароль не короче 4 символов')
    expect(passwordProblem('abcd')).toBe('')
  })
})

describe('sign-in fields', () => {
  it('keep the accessible names the tests and screen readers use', () => {
    render(<Form />)
    expect(screen.getByRole('textbox', { name: 'ИИН или номер телефона' })).toHaveAttribute(
      'inputmode',
      'tel',
    )
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('minlength', '4')
    expect(screen.getByRole('button', { name: 'Показать пароль' })).toBeInTheDocument()
  })

  it('shows nothing for an untouched empty field, even after leaving it', () => {
    render(<Form />)
    const login = screen.getByRole('textbox', { name: 'ИИН или номер телефона' })
    fireEvent.blur(login)
    expect(login).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText(/12 цифр ИИН/)).not.toBeInTheDocument()
    expect(screen.getByText('ИИН или +7 7XX XXX XX XX')).toBeInTheDocument()
  })

  it('shows a login problem after blur and clears it while the fix is typed', async () => {
    const user = userEvent.setup()
    render(<Form />)
    const login = screen.getByRole('textbox', { name: 'ИИН или номер телефона' })

    await user.type(login, '9501014')
    expect(screen.queryByText(/12 цифр ИИН/)).not.toBeInTheDocument()
    await user.tab()
    expect(login).toHaveAttribute('aria-invalid', 'true')
    expect(login).toHaveAccessibleDescription(/12 цифр ИИН/)

    await user.type(login, '00123')
    expect(login).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText(/12 цифр ИИН/)).not.toBeInTheDocument()
  })

  it('shows a short password after blur and clears it at four characters', async () => {
    const user = userEvent.setup()
    render(<Form />)
    const password = screen.getByLabelText('Пароль')

    await user.type(password, 'abc')
    expect(screen.queryByText('Пароль не короче 4 символов')).not.toBeInTheDocument()
    await user.tab()
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription('Пароль не короче 4 символов')

    await user.type(password, 'd')
    expect(screen.queryByText('Пароль не короче 4 символов')).not.toBeInTheDocument()
  })

  it('shows and hides the password', async () => {
    const user = userEvent.setup()
    render(<Form />)
    await user.type(screen.getByLabelText('Пароль'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Показать пароль' }))
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Скрыть пароль' }))
    expect(screen.getByLabelText('Пароль')).toHaveAttribute('type', 'password')
  })
})
