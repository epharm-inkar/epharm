// «Оспорить отзыв»: asking 2GIS to take a review down. Works on the examples of the show until the 2GIS service is connected.

import { useState } from 'react'
import type { Review } from '../api'
import { Sheet } from '../ui'

const REASONS = ['Отзыв о другой аптеке', 'Человек у нас не был', 'Оскорбления или угрозы', 'Реклама или спам', 'Один человек пишет несколько раз'] as const

export const Disputed = ({ reason }: { reason: string }) => <p className="dispute"><b>Оспорен.</b> {reason}. Ждём решение 2ГИС</p>

export function DisputeSheet({ r, close, send }: { r: Review; close: () => void; send: (reason: string) => void }) {
  const [reason, setReason] = useState<string>(REASONS[0])
  return (
    <Sheet title="Оспорить отзыв" close={close}>
      <p className="muted">{r.author}, аптека № {r.profileId}: «{r.text}»</p>
      <fieldset className="reasons">
        {REASONS.map((x) => <label key={x}><input type="radio" name="reason" checked={reason === x} onChange={() => setReason(x)} />{x}</label>)}
      </fieldset>
      <p className="muted">2ГИС проверяет жалобу и убирает отзыв, если он нарушает правила площадки. Плохую, но честную оценку не уберут, на неё лучше ответить.</p>
      <div className="actions"><button className="btn main" onClick={() => send(reason)}>Отправить в 2ГИС</button><button className="btn" onClick={close}>Отмена</button></div>
    </Sheet>
  )
}
