/**
 * Точное дата/время события (дд.мм чч:мм:сс). Рендерим в ЛОКАЛЬНОМ поясе зрителя (без фиксации
 * timeZone): кто из какого региона открыл админку — у того и пояс. Бэкенд отдаёт UTC (ISO с 'Z'),
 * браузер сам переводит в местное время.
 */
export function fmtWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/** «40 сек», «2 мин 5 сек», «1 ч 3 мин»: how long after the tip its product was sold. */
export function fmtElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds} сек`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return seconds % 60 ? `${minutes} мин ${seconds % 60} сек` : `${minutes} мин`
  return minutes % 60 ? `${Math.floor(minutes / 60)} ч ${minutes % 60} мин` : `${minutes / 60} ч`
}
