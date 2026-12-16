// The studio's own controls: «Смотреть как», the Telegram preview and connecting the AI.

import { useEffect, useRef, useState } from 'react'
import type { HelperPeople } from './api'
import { useSetAiKey } from './api'
import { plural } from './format'
import type { View } from './model'

export function RolePicker({ people, view, title, pick }: { people: HelperPeople | undefined; view: View; title: string; pick: (v: Partial<View>) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', off)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', off)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const choose = (v: Partial<View>) => {
    pick(v)
    setOpen(false)
    setQ('')
  }
  const needle = q.trim().toLowerCase()
  const managers = (people?.managers ?? []).filter((m) => !needle || m.name.toLowerCase().includes(needle)).slice(0, 40)

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button className="hs-chip" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog">
        <span className="hs-muted hs-wide-only">Смотреть как</span> {title} ▾
      </button>
      {open && (
        <div className="hs-glass hs-menu" role="dialog" aria-label="Чьими глазами смотреть">
          <div className="hs-label" style={{ margin: '2px 4px 6px' }}>Руководство</div>
          <button className="item" aria-current={view.role === 'director'} onClick={() => choose({ role: 'director', id: null })}>
            Генеральный директор <span className="hs-muted">вся сеть</span>
          </button>
          <div className="hs-label" style={{ margin: '14px 4px 6px' }}>Дивизионеры</div>
          {(people?.divisions ?? []).map((d) => (
            <button key={d.number} className="item" aria-current={view.role === 'division' && view.id === String(d.number)} onClick={() => choose({ role: 'division', id: String(d.number) })}>
              <span>Дивизион {d.number} · {d.director}</span>
              <span className="hs-muted">{d.pharmacies}</span>
            </button>
          ))}
          <div className="hs-label" style={{ margin: '14px 4px 6px' }}>Менеджеры аптечной сети</div>
          <input className="hs-input" placeholder="Фамилия МАС" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Найти МАС по фамилии" />
          <div style={{ marginTop: 6 }}>
            {managers.map((m, i) => (
              <button key={`${m.name}-${i}`} className="item" aria-current={view.role === 'manager' && view.id === m.name} onClick={() => choose({ role: 'manager', id: m.name })}>
                <span>{m.name}</span>
                <span className="hs-muted">{m.pharmacies} {plural(m.pharmacies, 'аптека', 'аптеки', 'аптек')}</span>
              </button>
            ))}
            {managers.length === 0 && <p className="hs-muted" style={{ fontSize: 13, margin: 8 }}>Никого не нашли</p>}
          </div>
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
    <div className="hs-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="hs-glass hs-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="hs-row" style={{ marginBottom: 14 }}>
          <b style={{ fontSize: 18 }}>{title}</b>
          <button className="hs-btn" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>
        {children}
      </div>
    </div>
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
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <p className="hs-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
        Ключ OpenRouter (sk-or-…) или OpenAI. Хранится на сервере зашифрованным, выводы станут разбором ИИ.
      </p>
      <input className="hs-input" type="password" autoComplete="off" placeholder="sk-or-v1-…" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Ключ ИИ" />
      {save.isError && <p style={{ color: 'var(--down)', margin: 0, fontSize: 13 }}>Ключ не подошёл. Проверьте его и попробуйте ещё раз.</p>}
      <button className="hs-btn primary" type="submit" disabled={!key.trim() || save.isPending}>
        {save.isPending ? 'Проверяю ключ…' : 'Подключить'}
      </button>
    </form>
  )
}
