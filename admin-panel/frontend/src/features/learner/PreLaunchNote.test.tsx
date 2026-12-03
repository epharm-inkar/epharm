import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PreLaunchEarnNote, PreLaunchNote } from './PreLaunchNote'
import { EarnSection } from './earn/EarnSection'

describe('PreLaunchNote', () => {
  it('explains the balance and the counted bonuses', () => {
    render(
      <>
        <PreLaunchNote />
        <PreLaunchEarnNote />
      </>,
    )
    expect(screen.getByTestId('pre-launch-note')).toHaveTextContent('Сейчас здесь не настоящая сумма')
    expect(screen.getByTestId('pre-launch-earn-note')).toHaveTextContent('посчитаны по вашим продажам')
  })

  it('is on «Бонусы» only before the launch', () => {
    const never = () => new Promise<never>(() => {})
    const view = render(<EarnSection fetchJson={never} preLaunch />)
    expect(screen.getByTestId('pre-launch-earn-note')).toBeInTheDocument()
    view.rerender(<EarnSection fetchJson={never} />)
    expect(screen.queryByTestId('pre-launch-earn-note')).not.toBeInTheDocument()
  })
})
