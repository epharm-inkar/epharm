// Everybody and every pharmacy of the view, three ways to look at them.

import { useOverview, type View } from '../api'
import { period } from '../format'
import { Title } from '../parts'
import { Team } from '../team'
import { Failed, Skeleton } from '../ui'

export function Network({ view }: { view: View }) {
  const q = useOverview(view)
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  return (
    <>
      <Title help="network">Люди и аптеки</Title>
      {q.isPending ? <Skeleton rows={9} /> : (
        <>
          <p className="muted lead">Неделя {period(q.data.from, q.data.to)}, сравнение с {period(q.data.previousFrom, q.data.previousTo)}</p>
          <Team d={q.data} view={view} full />
        </>
      )}
    </>
  )
}
