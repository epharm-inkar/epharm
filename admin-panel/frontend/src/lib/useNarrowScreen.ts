// Телефон: ширина до 767 px. Одни и те же данные рисуем таблицей на компьютере и карточками на телефоне.

import { useMediaQuery } from './useMediaQuery'

export function useNarrowScreen(): boolean {
  return useMediaQuery('(max-width: 767px)')
}
