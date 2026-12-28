import { useMe } from '../api'
import { setShow } from '../show'
import { Empty } from '../ui'

/** A section whose data does not come yet. An administrator may look at it filled with an example. */
export function NoSource({ title, text }: { title: string; text: string }) {
  const me = useMe()
  return (
    <section className="panel soon">
      <Empty title={title}><p>{text}</p>{me.data?.admin && <button className="btn main" onClick={() => setShow(true)}>Показать на примере</button>}</Empty>
    </section>
  )
}

/** The switch of the show, for an administrator. */
export function ShowSwitch({ on }: { on: boolean }) {
  return (
    <label className="show-switch">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => setShow(e.target.checked)} />
      <span><b>Показ с примерами</b><small>{on ? 'Где стоит метка «пример», данные придуманы. Жалобы и задания в таблицах тоже.' : 'Видно только настоящие данные.'}</small></span>
    </label>
  )
}
