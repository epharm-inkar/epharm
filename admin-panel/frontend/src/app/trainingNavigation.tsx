import type { ComponentType } from 'react'
import { IconDownload, IconPlayCircle, IconShield } from '@/ui/icons'

/**
 * Owner, 17.12.2026: «программа = онлайн-курс», so the training section is two tabs. The program,
 * its assignments and certificate settings live inside the course card; offline events, attendance,
 * results, analytics, settings and the AI exam are gone. «Отчёты» came on 22.12.2026 (INK-705): who passed one
 * course by city and pharmacy, who uses ePharm, for a period and in Excel.
 */
export type TrainingTab = 'courses' | 'reports' | 'certificates'

type TrainingNavigationIcon = ComponentType<{ size?: number; className?: string }>

export interface TrainingNavigationItem {
  value: TrainingTab
  label: string
  sidebarLabel: string
  title: string
  subtitle: string
  Icon: TrainingNavigationIcon
}

export const TRAINING_NAVIGATION: readonly TrainingNavigationItem[] = [
  {
    value: 'courses',
    label: 'Курсы',
    sidebarLabel: 'Курсы',
    title: 'Курсы',
    subtitle: 'Сколько фармацевтов прошли каждый курс',
    Icon: IconPlayCircle,
  },
  {
    value: 'reports',
    label: 'Отчёты',
    sidebarLabel: 'Отчёты',
    title: 'Отчёты по обучению',
    subtitle: 'Кто прошёл курс, кто начал и кто пользуется ePharm. Таблицу собираете сами и скачиваете в Excel',
    Icon: IconDownload,
  },
  {
    value: 'certificates',
    label: 'Сертификаты',
    sidebarLabel: 'Сертификаты',
    title: 'Сертификаты',
    subtitle: 'Поиск по номеру, фармацевту и курсу',
    Icon: IconShield,
  },
]

const trainingItemByValue = new Map(TRAINING_NAVIGATION.map((item) => [item.value, item]))

export function isTrainingTab(value: string | null): value is TrainingTab {
  return value !== null && trainingItemByValue.has(value as TrainingTab)
}

export function trainingItem(tab: TrainingTab): TrainingNavigationItem {
  return trainingItemByValue.get(tab) ?? TRAINING_NAVIGATION[0]
}

/** Old links (`?tab=programs`, `?tab=assignments`…) open the courses. */
export function trainingTabFromSearch(search: string | URLSearchParams): TrainingTab {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search
  const requested = params.get('tab')
  return isTrainingTab(requested) ? requested : 'courses'
}

export function trainingPath(tab: TrainingTab): string {
  return tab === 'courses' ? '/lms' : `/lms?tab=${encodeURIComponent(tab)}`
}
