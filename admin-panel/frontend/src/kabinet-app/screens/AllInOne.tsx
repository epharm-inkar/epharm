// The subjects that are still an example (listening, profit, shelves, saved sales), as tiles of the first page and as a line on
// the page of a pharmacy.

import { useMemo } from 'react'
import { useRescues, useReviews, type Pharmacy, type View } from '../api'
import { heardIn, wantedIn } from '../example/listen'
import { shelvesIn } from '../example/merch'
import { earnedIn, sumOf } from '../example/profit'
import { change, count, inWords, money, percent, plural, signed } from '../format'
import { Example, Tile } from '../parts'

export function useReviewsWaiting(view: View): number {
  return useReviews(view, 'waiting').data?.waiting ?? 0
}

export function ExampleTiles({ list, view, from }: { list: Pharmacy[]; view: View; from?: 'pharmacy' }) {
  const rescues = useRescues(view, 28)
  const { heard, shelves, earned } = useMemo(() => ({ heard: heardIn(list), shelves: shelvesIn(list), earned: earnedIn(list) }), [list])
  if (!heard.length) return null
  const refused = heard.reduce((a, h) => a + h.refused, 0)
  const wanted = wantedIn(heard)[0]
  const saved = (rescues.data?.items ?? []).filter((o) => o.status === 'paid' || o.status === 'done')
  const seen = shelves.filter((s) => s.state !== 'wait')
  const fix = shelves.filter((s) => s.state === 'fix')
  const profit = sumOf(earned, 'profit')
  const red = earned.filter((p) => p.profit < 0).length
  // From the page of a pharmacy the sections open for that pharmacy.
  const as = from && view.id ? `?as=pharmacy%3A${view.id}` : ''
  const one = list.length === 1
  return (
    <>
      <Tile to={`listen${as}`} title={<>Прослушка <Example /></>} value={money(heard.reduce((a, h) => a + h.lost, 0))} unit="ушло" bad>
        <em>{count(refused)} {plural(refused, 'покупатель', 'покупателя', 'покупателей')} без покупки за неделю</em>
        {wanted && <em>чаще всего нет: {inWords([wanted.name])}</em>}
      </Tile>
      <Tile to={`profit${as}`} title={<>Прибыль <Example /></>} value={money(profit)} unit="за месяц" bad={profit < 0}>
        <em>{signed(change(profit, sumOf(earned, 'profitBefore')))} к прошлому месяцу</em>
        {!one && red > 0 && <em className="bad">в минусе {red} {plural(red, 'аптека', 'аптеки', 'аптек')}</em>}
      </Tile>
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
