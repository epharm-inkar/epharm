import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FinalTest } from './FinalTest'

const questions = [
  { id: 'q1', prompt: 'Сколько дней курс?', options: ['5', '7', '10', '14'] },
  {
    id: 'q2',
    prompt: 'С какого возраста?',
    options: ['с 3 лет', 'с 6 месяцев', 'с 12 лет', 'с 18 лет'],
  },
  { id: 'q3', prompt: 'Форма выпуска?', options: ['таблетки', 'сироп', 'капли', 'мазь'] },
  { id: 'q4', prompt: 'Как принимать?', options: ['утром', 'вечером', 'до еды', 'после еды'] },
]

async function failOnce(backToLesson: (() => void) | null) {
  const user = userEvent.setup()
  const onSubmit = vi.fn().mockResolvedValue({
    score: 50,
    passed: false,
    correctAnswers: 2,
    totalQuestions: 4,
    attempt: 1,
    weakLessonIds: [],
  })
  render(
    <FinalTest
      lessonId="quiz-1"
      questions={questions}
      passingScore={75}
      attemptsUsed={0}
      bestScore={null}
      completed={false}
      lessonTitles={{}}
      onSubmit={onSubmit}
      onOpenLesson={vi.fn()}
      isLessonTest
      backToLesson={backToLesson}
    />,
  )
  // 75% of four questions is three: «4 из 5» and «3 из 4» (29.11.2026).
  expect(screen.getByText('Чтобы пройти, ответьте верно на 3 из 4')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Начать тест/ }))
  for (let index = 0; index < questions.length; index += 1) {
    await user.click(screen.getAllByRole('radio')[0])
    await user.click(screen.getByRole('button', { name: /Дальше|К отправке/ }))
  }
  await user.click(screen.getByRole('button', { name: /Отправить ответы/ }))
  expect(await screen.findByText('Пока не получилось')).toBeInTheDocument()
  return user
}

describe('FinalTest after a failed lesson test', () => {
  it('offers to go back to the lesson video next to «Пройти тест снова»', async () => {
    const backToLesson = vi.fn()
    const user = await failOnce(backToLesson)
    expect(screen.getByText('Пересмотрите видеоурок или пройдите тест снова.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Пройти тест снова/ })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: /Вернуться к видеоуроку/ }))
    expect(backToLesson).toHaveBeenCalledTimes(1)
  })

  it('shows no way back when the test has no video of its own', async () => {
    await failOnce(null)
    expect(screen.getByText('Повторите уроки курса.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Вернуться к видеоуроку/ })).not.toBeInTheDocument()
  })
})
