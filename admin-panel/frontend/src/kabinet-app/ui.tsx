// The few parts every page is built of.

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { problem } from './session'
import { signed } from './format'
import { nextSort, type Sort } from './sort'

export function Change({ value, quiet }: { value: number | null; quiet?: boolean }) {
  const tone = value === null || Math.abs(value) < 0.05 ? '' : value > 0 ? 'good' : 'bad'
  return <span className={`num ${quiet && tone === 'good' ? '' : tone}`}>{signed(value)}</span>
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton" role="status" aria-label="Загружается">
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  )
}

export function Failed({ error, again }: { error: unknown; again: () => void }) {
  return (
    <div className="empty" role="alert">
      <p>{problem(error)}</p>
      <button className="btn" onClick={again}>Повторить</button>
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  )
}

/** One of several views of the same page. */
export function Tabs<T extends string>({ value, options, pick, label }: { value: T; options: { id: T; title: string; count?: number }[]; pick: (id: T) => void; label: string }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} aria-pressed={o.id === value} onClick={() => pick(o.id)}>
          {o.title}
          {o.count ? <span className="tab-count">{o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function SortHead({ id, sort, set, children, first = 'desc', className }: { id: string; sort: Sort; set: (s: Sort) => void; children: ReactNode; first?: 'asc' | 'desc'; className?: string }) {
  const on = sort?.key === id
  return (
    <th className={className} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className="sort" onClick={() => set(nextSort(sort, id, first))}>
        {children}
        <span className="arrow" aria-hidden="true">{on ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  )
}

export function Stars({ value }: { value: number }) {
  return (
    <span className={value <= 2 ? 'stars bad' : 'stars'} role="img" aria-label={`Оценка ${value} из 5`}>
      {'★'.repeat(value)}
      <i>{'★'.repeat(5 - value)}</i>
    </span>
  )
}

/** A window over the page: closes with Esc, the cross or a click beside it; the focus goes in and comes back. */
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const shut = useRef(close)
  useEffect(() => {
    shut.current = close
  }, [close])
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLElement>('input,textarea,button:not(.close)')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') shut.current()
      if (e.key !== 'Tab' || !box.current) return
      const all = [...box.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input,textarea,select')]
      const [head, tail] = [all[0], all[all.length - 1]]
      if (e.shiftKey && document.activeElement === head) {
        e.preventDefault()
        tail?.focus()
      } else if (!e.shiftKey && document.activeElement === tail) {
        e.preventDefault()
        head?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    document.body.classList.add('locked')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('locked')
      before?.focus()
    }
  }, [])
  return (
    <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={box}>
        <header>
          <h2>{title}</h2>
          <button className="close" onClick={close} aria-label="Закрыть">×</button>
        </header>
        {children}
      </div>
    </div>
  )
}

type Tell = (text: string, undo?: () => void) => void
const Told = createContext<Tell>(() => undefined)
export const useTell = () => useContext(Told)

export function Toasts({ children }: { children: ReactNode }) {
  const [note, setNote] = useState<{ text: string; undo?: () => void; id: number } | null>(null)
  const tell = useCallback<Tell>((text, undo) => setNote({ text, undo, id: Date.now() }), [])
  useEffect(() => {
    if (!note) return
    const t = window.setTimeout(() => setNote(null), note.undo ? 8_000 : 4_500)
    return () => window.clearTimeout(t)
  }, [note])
  return (
    <Told.Provider value={tell}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {note && (
          <div className="toast" key={note.id}>
            <span>{note.text}</span>
            {note.undo && (
              <button onClick={() => { note.undo?.(); setNote(null) }}>Вернуть</button>
            )}
          </div>
        )}
      </div>
    </Told.Provider>
  )
}
