// «Находки» of «Прослушка»: what nobody would know without listening, by kind and by pharmacy.

import { useSearchParams } from 'react-router-dom'
import { AREAS, kindsOf, mixed, type Find } from '../example/finds'
import { money, plural } from '../format'
import { Go } from '../nav'
import { AllButton, useAll } from '../parts'
import { Empty } from '../ui'

export function Finds({ list }: { list: Find[] }) {
  const [sp, setSp] = useSearchParams()
  const kinds = kindsOf(list)
  const picked = kinds.find((k) => k.kind.id === sp.get('find'))?.kind
  const shown = picked ? list.filter((f) => f.kind === picked) : mixed(list)
  const all = useAll(shown.length, 15)
  const pick = (id: string) => setSp((p) => { if (id) p.set('find', id); else p.delete('find'); return p }, { replace: true })
  if (!list.length) return <div className="panel"><Empty title="За неделю ничего необычного" /></div>
  const one = new Set(list.map((f) => f.profileId)).size === 1
  return (
    <div className={one ? '' : 'finds'}>
      {!one && (
        <section className="panel kinds" aria-label="Что нашли">
          <h3>О чём не пишут в отчётах</h3>
          <ul>
            <li><button aria-pressed={!picked} onClick={() => pick('')}><span>Все находки</span><b className="num">{list.length}</b></button></li>
            {kinds.map((k) => <li key={k.kind.id}><button aria-pressed={picked === k.kind} onClick={() => pick(k.kind.id)}><span>{k.kind.title}</span><b className="num">{k.pharmacies}</b></button></li>)}
          </ul>
        </section>
      )}
      <div>
        {!one && (
          <label className="pick narrow">Что нашли
            <select className="field" value={picked?.id ?? ''} onChange={(e) => pick(e.target.value)}>
              <option value="">все находки: {list.length}</option>
              {kinds.map((k) => <option key={k.kind.id} value={k.kind.id}>{k.kind.title}: {k.pharmacies}</option>)}
            </select>
          </label>
        )}
        <ul className="panel list found">
          {shown.slice(0, all.n).map((f) => (
            <li key={f.id}>
              <div className="grow">
                <b>{f.kind.title}</b>
                <small>{!one && <><Go to={`pharmacy/${f.profileId}`}>№ {f.profileId}</Go>, {f.city}, МАС {f.manager}, </>}{one ? `${AREAS[f.kind.area]}, слышали` : 'слышали'} {f.times} {plural(f.times, 'раз', 'раза', 'раз')} за {f.days} {plural(f.days, 'день', 'дня', 'дней')}</small>
                <q>{f.kind.quote}</q>
                <p><span className="muted">Что это значит:</span> {f.kind.why}</p>
                <p><span className="muted">Что сделать:</span> {f.kind.todo.charAt(0).toLowerCase() + f.kind.todo.slice(1)}</p>
              </div>
              <span className="fact">{f.lost ? <><b className="num bad">−{money(f.lost)}</b><small>примерно в неделю</small></> : <><b className="bad">риск</b><small>не про деньги</small></>}</span>
              <Go to={`tasks/new?pharmacy=${f.profileId}&title=${encodeURIComponent(f.kind.title)}&body=${encodeURIComponent(`${f.kind.todo}. Покупатели говорят: «${f.kind.quote}».`)}`} className="btn">Дать задание</Go>
            </li>
          ))}
        </ul>
        <AllButton all={all} total={shown.length} />
      </div>
    </div>
  )
}
