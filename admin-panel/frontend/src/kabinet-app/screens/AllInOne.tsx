// The subjects that are still an example (listening, shelves, saved sales), as tiles of the first page and as a line on
// the page of a pharmacy.

import { useMemo } from 'react'
import { useRescues, useReviews, type Pharmacy, type View } from '../api'
import { DEMO } from '../demo/on'
import { alertsIn } from '../example/cameras'
import { findsIn, kindsOf } from '../example/finds'
import { heardIn } from '../example/listen'
import { shelvesIn } from '../example/merch'
import { count, inWords, money, percent, plural } from '../format'
import { Example, Tile } from '../parts'

export function useReviewsWaiting(view: View): number {
  return useReviews(view, 'waiting').data?.waiting ?? 0
}

export function ExampleTiles({ list, view, from }: { list: Pharmacy[]; view: View; from?: 'pharmacy' }) {
  const rescues = useRescues(view, 28)
  const { heard, shelves } = useMemo(() => ({ heard: heardIn(list), shelves: shelvesIn(list) }), [list])
  if (!heard.length) return null
  const refused = heard.reduce((a, h) => a + h.refused, 0)
  const finds = findsIn(list)
  const [often] = kindsOf(finds)
  const saved = (rescues.data?.items ?? []).filter((o) => o.status === 'paid' || o.status === 'done')
  const seen = shelves.filter((s) => s.state !== 'wait')
  const fix = shelves.filter((s) => s.state === 'fix')
  // From the page of a pharmacy the sections open for that pharmacy.
  const as = from && view.id ? `?as=pharmacy%3A${view.id}` : ''
  const one = list.length === 1
  return (
    <>
      <Tile to={`listen${as}`} title={<>Прослушка <Example /></>} value={money(heard.reduce((a, h) => a + h.lost, 0))} unit="ушло" bad>
        <em>{count(refused)} {plural(refused, 'покупатель', 'покупателя', 'покупателей')} без покупки за неделю</em>
        {often && <em>{finds.length} {plural(finds.length, 'находка', 'находки', 'находок')}, {list.length > 1 ? 'чаще всего' : 'например'}: {inWords([often.kind.title])}</em>}
      </Tile>
      {DEMO && <CameraTile list={list} as={as} />}
      <Tile to={`merch${as}`} title={<>Мерч <Example /></>} value={seen.length ? percent(Math.round(seen.reduce((a, s) => a + s.score, 0) / seen.length)) : '—'} unit="выкладки">
        {fix.length > 0 && <em className="bad">{one ? `нет: ${inWords(fix[0].missing)}` : `поправить полку: ${fix.length} апт.`}</em>}
        {shelves.length > seen.length && <em>ждём фото{one ? '' : `: ${shelves.length - seen.length} апт.`}</em>}
        {!fix.length && seen.length > 0 && <em>всё на месте</em>}
      </Tile>
      <Tile to={`saved${as}`} title={<>Спасли продаж <Example /></>} value={money(saved.reduce((a, o) => a + o.amount, 0))} unit="за 28 дней">
        <em>{count(saved.length)} {plural(saved.length, 'покупатель купил', 'покупателя купили', 'покупателей купили')} из соседней аптеки</em>
      </Tile>
    </>
  )
}

function CameraTile({ list, as }: { list: Pharmacy[]; as: string }) {
  const open = alertsIn(list).filter((a) => a.state !== 'done')
  const urgent = open.filter((a) => a.kind.urgent)
  return (
    <Tile to={`cameras${as}`} title="Камеры" value={open.length} unit={plural(open.length, 'алерт', 'алерта', 'алертов')} bad={urgent.length > 0}>
      {urgent.length > 0 && <em className="bad">срочных {urgent.length}: {inWords([urgent[0].kind.title])}</em>}
      {!urgent.length && open[0] && <em>{inWords([open[0].kind.title])}</em>}
      {!open.length && <em>всё спокойно</em>}
    </Tile>
  )
}
