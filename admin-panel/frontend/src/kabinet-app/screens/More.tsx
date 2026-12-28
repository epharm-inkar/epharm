import { ChevronRight } from 'lucide-react'
import { useShow, type Me } from '../api'
import { DEMO } from '../demo/on'
import { Go } from '../nav'
import { signOut } from '../session'
import { ShowSwitch } from './NoSource'

export function More({ me }: { me: Me }) {
  const show = useShow()
  return (
    <>
      <h1>Ещё</h1>
      <ul className="panel list links">
        <li><Go to="products"><span><b>Товары</b><small>что перестало продаваться и сколько теряем</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>
        <li><Go to="saved"><span><b>Спасённые продажи</b><small>товара не было, а покупатель остался</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>
        {show.on && <>
          <li><Go to="listen"><span><b>Прослушка</b><small>что покупатели говорят на кассе и чего нет в отчётах</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>
          {DEMO && <li><Go to="cameras"><span><b>Камеры</b><small>что они заметили сами и кто это разбирает</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>}
          <li><Go to="merch"><span><b>Мерч</b><small>фото полок и чего на них не хватает</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>
        </>}
        <li><Go to="learning"><span><b>Обучение</b><small>кто прошёл курс, а кто нет</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>
        {me.admin && <li><Go to="messages"><span><b>WhatsApp</b><small>{DEMO ? 'как приходят сообщения о проблемах' : 'подключение, телефоны и сообщения'}</small></span><ChevronRight size={18} aria-hidden="true" /></Go></li>}
      </ul>
      {me.admin && <ShowSwitch on={show.on} />}
      {!me.delivery && !show.on && <p className="muted">Тестовый режим. Людям ничего не уходит: ни в WhatsApp, ни на кассы, ни в 2ГИС.</p>}
      {!DEMO && <button className="btn" onClick={() => void signOut()}>Выйти</button>}
    </>
  )
}
