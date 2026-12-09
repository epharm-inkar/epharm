// INK-444: an introduction course issues no certificate, so its path must not promise one.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useUiStore } from '@/app/store'
import { CoursePath, type PathLesson } from './CoursePath'

const video: PathLesson = {
  id: 'lsn_epharm_intro_video',
  title: 'Как работает ePharm',
  kind: 'video',
  videoUrl: '/media/kak-rabotaet-epharm.mp4',
  durationMin: 3,
  done: false,
  locked: false,
}

beforeEach(() => useUiStore.setState({ language: 'ru' }))
afterEach(() => useUiStore.setState({ language: 'ru' }))

describe('CoursePath', () => {
  it('ends with the certificate stop for an ordinary course', () => {
    render(<CoursePath lessons={[video]} certificateReady={false} onOpenLesson={() => {}} />)
    expect(screen.getByText('Сертификат после итогового теста')).toBeInTheDocument()
  })

  it('shows no certificate stop for a course without a certificate, before and after it is done', () => {
    const { rerender } = render(
      <CoursePath
        lessons={[video]}
        certificateReady={false}
        withCertificate={false}
        onOpenLesson={() => {}}
      />,
    )
    expect(screen.queryByText(/Сертификат/)).not.toBeInTheDocument()
    expect(screen.getByText('Как работает ePharm')).toBeInTheDocument()

    rerender(
      <CoursePath
        lessons={[{ ...video, done: true }]}
        certificateReady
        withCertificate={false}
        onOpenLesson={() => {}}
      />,
    )
    expect(screen.queryByText(/Сертификат/)).not.toBeInTheDocument()
  })
})
