// The assistant's own controls: «Кого смотрим» with search, the dialog frame and connecting the AI.

import { useEffect, useRef, useState } from 'react'
import type { HelperPeople } from './api'
import { useSetAiKey } from './api'
import { plural } from './format'
import type { View } from './model'

function useDismiss(open: boolean, close: () => void) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close()
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', off)
      document.removeEventListener('keydown', esc)
    }
  }, [open, close])
  return box
}

export function Picker({ people, view, title, pick }: { people: HelperPeople | undefined; view: View; title: string; pick: (v: Partial<View>) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useDismiss(open, () => setOpen(false))
  const choose = (v: Partial<View>) => {
    pick(v)
    setOpen(false)
    setQ('')
  }
  const needle = q.trim().toLowerCase()
  const divisions = (people?.divisions ?? []).filter(
    (d) => !needle || `дивизион ${d.number} ${d.director}`.toLowerCase().includes(needle),
  )
  const managers = (people?.managers ?? []).filter((m) => !needle || m.name.toLowerCase().includes(needle)).slice(0, 60)

  return (
    <div ref={box} className="hs-picker-box">
      <button className="hs-picker" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" title="Кого смотрим">
        <span>{title}</span> <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="hs-menu" role="dialog" aria-label="Кого смотрим">
          <input
            className="hs-input"
            autoFocus
            placeholder="Дивизион или фамилия МАС"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Найти дивизион или МАС"
          />
          {!needle && (
            <>
              <div className="group">Сеть</div>
              <button className="item" aria-current={view.role === 'director'} onClick={() => choose({ role: 'director', id: null })}>
                <span>Вся сеть</span>
                <span className="hs-faint">{people?.pharmacies ?? ''}</span>
              </button>
            </>
          )}
          {divisions.length > 0 && <div className="group">Дивизионы</div>}
          {divisions.map((d) => (
            <button
              key={d.number}
              className="item"
              aria-current={view.role === 'division' && view.id === String(d.number)}
              onClick={() => choose({ role: 'division', id: String(d.number) })}
            >
              <span>Дивизион {d.number} · {d.director}</span>
              <span className="hs-faint">{d.pharmacies}</span>
            </button>
          ))}
          {managers.length > 0 && <div className="group">МАС</div>}
          {managers.map((m, i) => (
            <button
              key={`${m.name}-${i}`}
              className="item"
              aria-current={view.role === 'manager' && view.id === m.name}
              onClick={() => choose({ role: 'manager', id: m.name })}
            >
              <span>{m.name}</span>
              <span className="hs-faint">{m.pharmacies} {plural(m.pharmacies, 'аптека', 'аптеки', 'аптек')}</span>
            </button>
          ))}
          {divisions.length === 0 && managers.length === 0 && <p className="hs-faint" style={{ margin: '0.8em 0.5em' }}>Никого не нашли</p>}
        </div>
      )}
    </div>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <>
      <div className="hs-scrim" onMouseDown={onClose} />
      <div className="hs-panel" role="dialog" aria-modal="true" aria-label={title} style={{ width: 'min(520px, 100%)' }}>
        <div className="hs-panel-head">
          <h2 style={{ flex: 1 }}>{title}</h2>
          <button className="hs-btn" onClick={onClose} aria-label="Закрыть">Закрыть</button>
        </div>
        <div className="hs-panel-body">{children}</div>
      </div>
    </>
  )
}

export function AiKeyForm({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState('')
  const save = useSetAiKey()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (key.trim()) save.mutate(key.trim(), { onSuccess: onDone })
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: '0.8em' }}
    >
      <p className="hs-muted">Ключ OpenRouter (sk-or-…) или OpenAI. Хранится на сервере зашифрованным, выводы станут разбором ИИ.</p>
      <input className="hs-input" type="password" autoComplete="off" placeholder="sk-or-v1-…" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Ключ ИИ" />
      {save.isError && <p className="hs-down">Ключ не подошёл. Проверьте его и попробуйте ещё раз.</p>}
      <button className="hs-btn primary" type="submit" disabled={!key.trim() || save.isPending}>
        {save.isPending ? 'Проверяю ключ…' : 'Подключить ИИ'}
      </button>
    </form>
  )
}
