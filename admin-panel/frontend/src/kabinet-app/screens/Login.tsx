import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { problem, signIn, signOut } from '../session'

export function Login({ denied }: { denied?: string }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const client = useQueryClient()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.includes('@') || !password) return setError('Введите почту и пароль')
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
      await client.invalidateQueries()
    } catch (err) {
      setError(problem(err))
    } finally {
      setBusy(false)
    }
  }

  if (denied) {
    return (
      <main className="alone">
        <h1>Кабинет аптек</h1>
        <p>{denied}.</p>
        <button className="btn" onClick={() => void signOut()}>Войти под другой учёткой</button>
      </main>
    )
  }
  return (
    <main className="alone">
      <h1>Кабинет аптек</h1>
      <p className="muted">Вход тот же, что в админку ePharm.</p>
      <form onSubmit={(e) => void submit(e)} noValidate>
        <label className="lab">Почта
          <input className="field" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </label>
        <label className="lab">Пароль
          <input className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="bad" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>{busy ? 'Вхожу…' : 'Войти'}</button>
      </form>
    </main>
  )
}
