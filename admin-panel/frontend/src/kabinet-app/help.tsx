// What stands behind the «?» of each page: a short moving picture of what happens there, three things to know, and where the
// figures come from. Without motion (a setting of the phone or computer) a picture shows its last frame.

import type { ReactNode } from 'react'

const Stage = ({ label, children }: { label: string; children: ReactNode }) => (
  <svg className="scene" viewBox="0 0 480 190" role="img" aria-label={label}>{children}</svg>
)

const Hand = ({ className }: { className: string }) => (
  <path className={`hand ${className}`} d="M0 0l0 21 5-5 4 9 4-2-4-9 7 0z" />
)

const DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
const Today = () => (
  <Stage label="Столбики продаж по дням, чёрточка прошлой недели и список дел с кнопкой">
    {[52, 66, 84, 60, 70, 74, 58].map((h, i) => (
      <g key={i} transform={`translate(${24 + i * 28} 0)`}>
        <rect className="s-grow" style={{ animationDelay: `${i * 0.09}s` }} x="0" y={128 - h} width="18" height={h} rx="3" />
        <rect className="s-ink s-late" x="-2" y={128 - [60, 60, 68, 64, 62, 66, 64][i]} width="22" height="3" rx="1" />
        <text x="9" y="146" textAnchor="middle">{DAYS[i]}</text>
      </g>
    ))}
    <g transform="translate(252 26)">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 44})`}>
          <rect className="s-paper" width="204" height="36" rx="8" />
          <rect className="s-line" x="12" y="11" width={[88, 104, 76][i]} height="5" rx="2.5" />
          <rect className="s-line dim" x="12" y="21" width={[60, 48, 66][i]} height="4" rx="2" />
          <rect className={i === 0 ? 's-main' : 's-tint'} x="146" y="8" width="48" height="20" rx="6" />
        </g>
      ))}
      <Hand className="to-button" />
    </g>
  </Stage>
)

const Network = () => (
  <Stage label="Нажали на заголовок столбца, и строки встали по порядку">
    <g transform="translate(40 22)">
      <text x="0" y="8">Кто</text>
      <text x="400" y="8" textAnchor="end" className="s-strong">Продажи ↓</text>
      {[[150, 'a'], [250, 'b'], [90, 'c']].map(([w, k], i) => (
        <g key={k} className={`s-row-${k}`} style={{ transform: `translateY(${[70, 26, 114][i]}px)` }}>
          <circle className="s-tint" cx="13" cy="15" r="13" />
          <rect className="s-line" x="38" y="12" width={[74, 60, 84][i]} height="6" rx="3" />
          <rect className="s-main" x={400 - Number(w)} y="6" width={Number(w)} height="18" rx="4" />
        </g>
      ))}
      <Hand className="to-head" />
    </g>
  </Stage>
)

const Voice = () => (
  <Stage label="Жалоба переходит из новых в работу и закрывается">
    {['Новая', 'В работе', 'Закрыта'].map((t, i) => (
      <g key={t} transform={`translate(${20 + i * 150} 20)`}>
        <text x="0" y="8">{t}</text>
        <rect className="s-tint" y="18" width="140" height="126" rx="10" />
      </g>
    ))}
    <g className="s-card">
      <rect className="s-paper" width="120" height="70" rx="8" />
      <rect className="s-bad" x="12" y="12" width="52" height="6" rx="3" />
      <rect className="s-line dim" x="12" y="27" width="94" height="4" rx="2" />
      <rect className="s-line dim" x="12" y="37" width="80" height="4" rx="2" />
      <g className="s-done"><circle className="s-main" cx="98" cy="54" r="10" /><path className="s-tick" d="M93.5 54l3.5 3.5 6-7" /></g>
    </g>
    <text x="20" y="180">Срочную видят сразу МАС и дивизионер, через 3 часа директор</text>
  </Stage>
)

const Tasks = () => (
  <Stage label="Дивизионер даёт задание МАС или фармацевтам, МАС даёт фармацевтам, отчёт возвращается тому, кто дал">
    <path className="s-way" d="M96 92H196M284 92C320 92 320 44 352 44M284 92H352M284 92C320 92 320 140 352 140M52 66C70 8 300 0 352 30" />
    <g transform="translate(8 66)"><rect className="s-ink" width="88" height="52" rx="10" /><text className="s-white" x="44" y="31" textAnchor="middle">Дивизионер</text></g>
    <g transform="translate(196 66)"><rect className="s-main" width="88" height="52" rx="10" /><text className="s-white" x="44" y="31" textAnchor="middle">МАС</text></g>
    {[24, 72, 120].map((y, i) => (
      <g key={y} transform={`translate(352 ${y})`}>
        <rect className="s-paper" width="120" height="40" rx="8" /><text x="12" y="25">Фармацевт</text>
        <g className="s-done" style={{ animationDelay: `${i * 0.35}s` }}><circle className="s-main" cx="102" cy="20" r="9" /><path className="s-tick" d="M97.5 20l3 3 6-6" /></g>
      </g>
    ))}
    <circle className="s-ball a" r="7" /><circle className="s-ball b" r="7" />
  </Stage>
)

const Products = () => (
  <Stage label="Товар закончился на полке, покупатель уходит, выручка теряется">
    <rect className="s-shelf" x="24" y="122" width="250" height="6" rx="3" />
    {[0, 1, 2, 3].map((i) => (
      <g key={i} className={i === 2 ? 's-gone' : ''} transform={`translate(${36 + i * 60} 0)`}>
        <rect className={i === 2 ? 's-bad' : 's-main'} x="0" y="62" width="44" height="60" rx="5" />
        <rect className="s-white" x="9" y="78" width="26" height="5" rx="2.5" /><rect className="s-white" x="9" y="88" width="18" height="4" rx="2" />
      </g>
    ))}
    <rect className="s-hole" x="156" y="62" width="44" height="60" rx="5" />
    <g className="s-lost" transform="translate(300 52)">
      <text className="s-big s-red" x="0" y="34">−4 200 ₸</text><text x="0" y="58">в неделю, пока</text><text x="0" y="75">полка пустая</text>
    </g>
    <text x="24" y="164">Раньше продавали, а за неделю ни одной продажи</text>
  </Stage>
)

const Learning = () => (
  <Stage label="Фармацевты один за другим проходят курс">
    {Array.from({ length: 16 }, (_, i) => (
      <g key={i} transform={`translate(${40 + (i % 8) * 36} ${48 + Math.floor(i / 8) * 58})`}>
        <circle className="s-tint" cy="-8" r="8" /><path className="s-tint" d="M-13 20a13 13 0 0126 0z" />
        {i < 11 && <g className="s-pop" style={{ animationDelay: `${0.4 + i * 0.16}s` }}><circle className="s-main" cy="-8" r="8" /><path className="s-main" d="M-13 20a13 13 0 0126 0z" /></g>}
      </g>
    ))}
    <text className="s-big" x="352" y="84">69%</text><text x="352" y="106">прошли курс</text>
    <text x="28" y="170">Зелёные прошли, серым напоминает их МАС</text>
  </Stage>
)

const Saved = () => (
  <Stage label="Товара нет в этой аптеке, фармацевт заказывает его из соседней, покупатель платит и получает">
    <path className="s-way" d="M116 92H186M294 92H364" />
    <g transform="translate(24 60)"><circle className="s-ink" cx="46" cy="14" r="14" /><path className="s-ink" d="M20 62a26 26 0 0152 0z" /><text x="46" y="84" textAnchor="middle">Покупатель</text></g>
    <g transform="translate(186 54)"><rect className="s-paper" width="108" height="72" rx="10" /><text x="54" y="28" textAnchor="middle">Эта аптека</text><rect className="s-hole" x="40" y="38" width="28" height="24" rx="4" /></g>
    <g transform="translate(364 54)"><rect className="s-paper" width="108" height="72" rx="10" /><text x="54" y="28" textAnchor="middle">Соседняя</text><rect className="s-main" x="40" y="38" width="28" height="24" rx="4" /></g>
    <g className="s-parcel"><rect className="s-main" width="28" height="24" rx="4" /></g>
    <g className="s-lost" transform="translate(170 168)"><text className="s-strong s-green">+4 200 ₸ остались в сети</text></g>
  </Stage>
)

const Messages = () => (
  <Stage label="Телефон считывает код, и сообщения начинают уходить">
    <rect className="s-paper" x="40" y="24" width="132" height="132" rx="12" />
    {Array.from({ length: 49 }, (_, i) => ((i * 7 + (i % 5) * 3) % 4 < 2 ? <rect key={i} className="s-ink" x={56 + (i % 7) * 14.5} y={40 + Math.floor(i / 7) * 14.5} width="12" height="12" rx="2" /> : null))}
    <rect className="s-scan" x="48" y="86" width="116" height="3" rx="1.5" />
    <rect className="s-ink" x="232" y="18" width="80" height="146" rx="14" /><rect className="s-white" x="238" y="28" width="68" height="126" rx="8" />
    {[0, 1, 2].map((i) => <rect key={i} className="s-main s-pop" style={{ animationDelay: `${1.6 + i * 0.5}s` }} x="246" y={40 + i * 34} width={[48, 38, 52][i]} height="24" rx="7" />)}
    <text x="338" y="84">Жалобы, задания</text><text x="338" y="103">и утренняя сводка</text>
  </Stage>
)

export interface Help {
  title: string
  Scene: () => ReactNode
  points: [string, string][]
  source: string
}

const Listen = () => (
  <Stage label="Звук разговора превращается в текст, а текст в сумму, которую не продали">
    <g transform="translate(24 44)">{Array.from({ length: 18 }, (_, i) => { const h = 18 + ((i * 37) % 60); return <rect key={i} className="s-grow" style={{ animationDelay: `${i * 0.06}s` }} x={i * 9} y={50 - h / 2} width="5" height={h} rx="2.5" /> })}</g>
    <g className="s-pop" transform="translate(214 34)"><rect className="s-paper" width="120" height="46" rx="10" /><text x="12" y="20">Есть в пакетиках?</text><text x="12" y="37">Нет, закончилось</text></g>
    <g className="s-lost" transform="translate(352 104)"><text className="s-strong s-red" fontSize="22">−3 220 ₸</text></g>
    <text x="24" y="174">Кто ушёл без покупки и почему</text>
  </Stage>
)

const Profit = () => (
  <Stage label="Из продаж вычитаются закупка, аренда и зарплата, остаётся прибыль">
    {([['Продажи', 150, 's-ink'], ['Закупка', 112, 's-tint'], ['Аренда, зарплата', 26, 's-bad'], ['Прибыль', 12, 's-main']] as const).map(([t, w, tone], i) => (
      <g key={t} transform={`translate(24 ${22 + i * 38})`}><text y="16">{t}</text><rect className={i ? `${tone} s-late` : tone} x="130" width={w * 2.1} height="22" rx="4" /></g>
    ))}
  </Stage>
)

const Merch = () => (
  <Stage label="На полке пустое место, на нём появляется товар">
    <g transform="translate(90 30)">
      {[0, 1, 2, 3].map((i) => (i === 2 ? <g key={i}><rect className="s-hole" x={i * 76} y="10" width="58" height="76" rx="6" /><rect className="s-main s-late" x={i * 76} y="10" width="58" height="76" rx="6" /></g> : <rect key={i} className="s-main" opacity={0.5 + i * 0.15} x={i * 76} y="10" width="58" height="76" rx="6" />))}
      <rect className="s-shelf" x="-12" y="88" width="310" height="8" rx="3" />
    </g>
    <text x="90" y="164">Чего нет на фото, видно сразу</text>
  </Stage>
)

export const HELP = {
  today: {
    title: 'Как читать главную', Scene: Today,
    points: [
      ['Столбики', 'Продажи по дням за последнюю полную неделю. Чёрточка на столбике: тот же день неделей раньше.'],
      ['Плитки', 'В каждой одна тема: главная цифра и что там не так. Красное требует внимания. Нажмите на плитку, откроется раздел.'],
      ['Кто внизу', 'Нажмите на человека и увидите кабинет его глазами. Заголовок столбца меняет порядок.'],
    ],
    source: 'продажи из Стандарт-Н за закрытые дни, рейтинг из 2ГИС, обучение из ePharm.',
  },
  network: {
    title: 'Люди и аптеки', Scene: Network,
    points: [
      ['Три вида', '«Таблица»: все цифры рядом. «Сравнение»: одна цифра полосками, сразу видно лучших и отстающих. «Дерево»: от дивизионера к МАС, аптекам и фармацевтам.'],
      ['Порядок', 'Первое нажатие на заголовок сортирует, второе переворачивает, третье возвращает как было.'],
      ['Теряем в неделю', 'Сколько аптеки недополучают на товарах, которые раньше продавали, а за неделю не продали ни разу.'],
    ],
    source: 'продажи из Стандарт-Н, чеки фармацевтов с касс, где стоит ePharm, рейтинг из 2ГИС.',
  },
  voice: {
    title: 'Отзывы и жалобы', Scene: Voice,
    points: [
      ['Жалобы', 'На что покупатели пожаловались боту на сайте и в Instagram. Закрыть можно, только написав, что сделали.'],
      ['Кто разбирает', 'Сначала МАС аптеки. Не закрыл за сутки: дивизионер, за двое суток: директор. Срочную (здоровье, срок годности, обращение в органы) сразу видят МАС и дивизионер, через 3 часа директор.'],
      ['Рейтинг', 'Оценка каждой аптеки в 2ГИС. Плохой отзыв: одна или две звезды.'],
    ],
    source: 'жалобы от бота Аптеки со склада, рейтинг из карточек 2ГИС.',
  },
  tasks: {
    title: 'Кто кому даёт задания', Scene: Tasks,
    points: [
      ['Сверху вниз', 'Директор даёт всем. Дивизионер: своим МАС и фармацевтам. МАС: только своим фармацевтам.'],
      ['Лично или на аптеку', 'Лично: отчитывается каждый фармацевт. На аптеку: один отчёт от всей аптеки.'],
      ['Отчёт', 'Исполнитель присылает фото и пару слов. Тот, кто дал задание, принимает или возвращает с пояснением.'],
    ],
    source: 'задания хранятся в кабинете.',
  },
  products: {
    title: 'Сколько теряем на товарах', Scene: Products,
    points: [
      ['Перестали продаваться', 'Аптека продавала товар три недели подряд, а за последнюю ни разу. Потеря: сколько она сама выручала на нём за неделю.'],
      ['Нет в аптеках', 'Товар продают 7 из 10 аптек сети, а эта ни разу за месяц. Потеря: сколько на нём обычно выручает одна аптека.'],
      ['Это оценка', 'Часть покупателей взяла замену, поэтому на деле потеря может быть меньше.'],
    ],
    source: 'продажи и остатки из Стандарт-Н.',
  },
  learning: {
    title: 'Обучение', Scene: Learning,
    points: [
      ['Курсы', 'Наверху все курсы, которые назначены. Нажмите на курс, ниже будут цифры по нему.'],
      ['Кто отстаёт', 'Полоска показывает долю прошедших у каждого дивизионера, МАС или аптеки.'],
      ['Фамилии', 'Список тех, кто не прошёл. Его можно скопировать и отправить.'],
    ],
    source: 'ePharm, те же цифры, что в отчёте «Обучение» админки. Тестовые учётки не считаем.',
  },
  saved: {
    title: 'Спасённые продажи', Scene: Saved,
    points: [
      ['Что это', 'Товара в аптеке не было. Фармацевт не отпустил покупателя, а заказал из соседней аптеки сети: самовывозом или курьером.'],
      ['Кому засчитано', 'Фармацевту и аптеке, где покупатель спросил, а не той, где лежал товар.'],
      ['Что считаем', 'Только оплаченные заказы. Кто не оплатил, показан отдельно.'],
    ],
    source: 'кнопка «Заказ покупателю» на кассе.',
  },
  listen: {
    title: 'Прослушка', Scene: Listen,
    points: [
      ['Чего не хватило', 'Что спрашивали на кассе и не купили: нет товара, не та дозировка, дорого. Рядом сколько аптек сети его держат.'],
      ['Люди и аптеки', 'Как встречают покупателя: поздоровались ли, предложили ли замену или товар к покупке.'],
      ['Разговоры', 'Текст разговора и чем он закончился. Из него сразу можно дать задание.'],
    ],
    source: 'микрофон на кассе. Сейчас это пример.',
  },
  profit: {
    title: 'Прибыльность', Scene: Profit,
    points: [
      ['Прибыль', 'Продажи минус закупка товара, аренда, зарплата и прочие расходы.'],
      ['От продаж', 'Сколько процентов от продаж остаётся. Так можно сравнить большую аптеку с маленькой.'],
      ['В минусе', 'Аптеки, где расходы больше наценки. Чаще всего там мало продаж при той же аренде.'],
    ],
    source: 'продажи из Стандарт-Н настоящие, расходы и прибыль пока пример.',
  },
  merch: {
    title: 'Мерч', Scene: Merch,
    points: [
      ['Фото полки', 'Фармацевт фотографирует полку. Кабинет сравнивает фото с планом выкладки.'],
      ['Чего нет', 'Пустое место обведено красным, под фото написано, какого товара не хватает.'],
      ['Что дальше', 'Кнопка «Дать задание» отправит аптеке список и попросит новое фото.'],
    ],
    source: 'фото от аптек. Сейчас это пример, фото нарисованы.',
  },
  messages: {
    title: 'WhatsApp', Scene: Messages,
    points: [
      ['Подключение', 'Нажмите «Подключить номер» и считайте код телефоном: Настройки, Связанные устройства.'],
      ['Когда пишет', 'С 9:00 до 20:00, одному человеку не больше трёх сообщений в день. Срочные жалобы сверх этого.'],
      ['Если номер отвалится', 'Придёт сообщение в тот же чат Telegram, куда бот присылает жалобы.'],
    ],
    source: 'служба WhatsApp на сервере сайта.',
  },
} satisfies Record<string, Help>

export type HelpId = keyof typeof HELP
