import { useMemo, useState } from 'react'
import type { HelperPeople, HelperRole } from './helperApi'

const ROLES: { role: HelperRole; label: string; hint: string }[] = [
  { role: 'director', label: 'Директор', hint: 'Вся сеть' },
  { role: 'division', label: 'Дивизионер', hint: 'Свой дивизион' },
  { role: 'manager', label: 'МАС', hint: 'Свои аптеки' },
]

interface Props {
  people: HelperPeople | undefined
  role: HelperRole
  id: string | null
  onPick: (role: HelperRole, id: string | null) => void
}

/** «Смотреть как»: the head of the network, a division head picked by name, or a network manager found by surname. */
export function ViewPicker({ people, role, id, onPick }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const baseRole: HelperRole = role === 'pharmacy' ? 'director' : role
  const [tab, setTab] = useState<HelperRole>(baseRole)
  const managers = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = people?.managers ?? []
    return q ? list.filter((m) => m.name.toLowerCase().includes(q)) : list
  }, [people, query])

  const pickRole = (next: HelperRole) => {
    setTab(next)
    setOpen(next !== 'director')
    if (next === 'director') onPick('director', null)
  }

  return (
    <div className="helper-picker">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-400">Смотреть как</span>
        <div role="tablist" aria-label="Смотреть как" className="helper-segment">
          {ROLES.map((r) => {
            const active = (open ? tab : baseRole) === r.role
            return (
              <button
                key={r.role}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? 'is-active' : ''}
                onClick={() => pickRole(r.role)}
              >
                {r.label}
              </button>
            )
          })}
        </div>
      </div>

      {open && tab === 'division' && (
        <div className="helper-choices" aria-label="Дивизионы">
          {(people?.divisions ?? []).map((d) => (
            <button
              key={d.number}
              type="button"
              className={`helper-choice ${role === 'division' && id === String(d.number) ? 'is-active' : ''}`}
              onClick={() => {
                onPick('division', String(d.number))
                setOpen(false)
              }}
            >
              <span className="helper-choice-num">{d.number}</span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-ink-800">{d.director || `Дивизион ${d.number}`}</span>
                <span className="block text-[12px] text-ink-400">{d.pharmacies} аптек</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {open && tab === 'manager' && (
        <div className="mt-3">
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Фамилия менеджера аптек"
            aria-label="Фамилия менеджера аптек"
            className="helper-search"
          />
          <div className="helper-choices helper-choices-scroll" aria-label="Менеджеры аптек">
            {managers.map((m) => (
              <button
                key={m.name}
                type="button"
                className={`helper-choice ${role === 'manager' && id === m.name ? 'is-active' : ''}`}
                onClick={() => {
                  onPick('manager', m.name)
                  setOpen(false)
                }}
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink-800">{m.name}</span>
                  <span className="block text-[12px] text-ink-400">
                    {m.pharmacies} аптек{m.divisions.length ? ` · дивизион ${m.divisions.join(', ')}` : ''}
                  </span>
                </span>
              </button>
            ))}
            {!managers.length && <p className="px-1 py-3 text-[13px] text-ink-400">Никого не нашли</p>}
          </div>
        </div>
      )}
    </div>
  )
}
