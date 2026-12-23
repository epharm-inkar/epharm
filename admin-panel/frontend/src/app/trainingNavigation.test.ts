import { describe, expect, it } from 'vitest'
import {
  TRAINING_NAVIGATION,
  trainingItem,
  trainingPath,
  trainingTabFromSearch,
} from './trainingNavigation'

describe('training navigation', () => {
  it('has the courses, the reports and the certificates', () => {
    expect(TRAINING_NAVIGATION.map((item) => item.value)).toEqual(['courses', 'reports', 'certificates'])
  })

  it.each(TRAINING_NAVIGATION)('builds and reads the deep link of $value', ({ value }) => {
    const path = trainingPath(value)
    const search = path.includes('?') ? path.slice(path.indexOf('?')) : ''
    expect(trainingTabFromSearch(search)).toBe(value)
    expect(trainingItem(value).sidebarLabel).not.toHaveLength(0)
  })

  it('opens the courses for removed tabs and old links', () => {
    expect(trainingTabFromSearch('?tab=programs')).toBe('courses')
    expect(trainingTabFromSearch('?tab=assignments')).toBe('courses')
    expect(trainingTabFromSearch('?action=assign&pharmacists=ph-1')).toBe('courses')
    expect(trainingTabFromSearch('')).toBe('courses')
  })
})
