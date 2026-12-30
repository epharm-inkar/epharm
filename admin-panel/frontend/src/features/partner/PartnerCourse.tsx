import { useMemo, useRef, useState } from 'react'
import type { CourseDto, CourseLessonDto } from '@/lib/api-types'
import { formatNum } from '@/mocks/fixtures'
import CoursePreview from '@/features/lms/CoursePreview'
import { lessonGroups } from '@/features/learner/course/lessonGroups'
import { plural } from './figures'

function describe(lesson: CourseLessonDto): string {
  const questions = lesson.quizDrawCount ?? lesson.quizQuestions.length
  const what =
    lesson.kind === 'quiz' || lesson.kind === 'test'
      ? `Тест, ${questions} ${plural(questions, 'вопрос', 'вопроса', 'вопросов')}, проходной балл ${lesson.quizPassingScore}`
      : lesson.kind === 'live'
        ? 'Прямой эфир'
        : lesson.kind === 'video' || lesson.videoUrl
          ? 'Видео'
          : 'Материал для чтения'
  return lesson.durationMin > 0 ? `${what} · ${lesson.durationMin} мин` : what
}

/** «Курс»: what it consists of, and the pharmacist's own screens beside it. Nothing here can be changed. */
export function PartnerCourse({ course }: { course: CourseDto }) {
  const lessons = useMemo(() => [...course.lessonItems].sort((a, b) => a.order - b.order), [course.lessonItems])
  const groups = lessonGroups(lessons)
  const [open, setOpen] = useState<string | null>(null)
  const phone = useRef<HTMLDivElement>(null)
  const minutes = lessons.reduce((sum, lesson) => sum + lesson.durationMin, 0)

  const show = (id: string) => {
    setOpen(id)
    // On a phone the screen stands under the list: bring it up. Beside the list it is already in sight.
    if (window.matchMedia?.('(max-width: 1023px)').matches) phone.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_440px]">
      <section className="card p-4 sm:p-6" aria-labelledby="partner-course">
        <h2 id="partner-course" className="text-[16px] font-bold text-ink-900">
          Из чего состоит курс
        </h2>
        <p className="mt-1 text-[13px] text-ink-500">
          {formatNum(groups.total)} {plural(groups.total, 'урок', 'урока', 'уроков')}
          {minutes > 0 && ` · ${formatNum(minutes)} мин`}
        </p>
        {course.description && (
          <p className="mt-3 whitespace-pre-line text-[14px] leading-6 text-ink-700">{course.description}</p>
        )}
        <ul className="mt-4 border-t border-ink-100">
          {lessons.map((lesson) => (
            <li key={lesson.id} className="border-b border-ink-100">
              <button
                type="button"
                aria-current={open === lesson.id ? 'true' : undefined}
                className={`flex w-full items-baseline gap-3 px-2 py-3 text-left hover:bg-paper-hover ${open === lesson.id ? 'bg-paper-hover' : ''}`}
                onClick={() => show(lesson.id)}
              >
                <span className="num w-5 shrink-0 text-right text-[13px] font-bold text-ink-500">
                  {groups.joined[lesson.id] ? '' : groups.numberOf[lesson.id]}
                </span>
                <span className="min-w-0">
                  <span className="block break-words text-[14px] font-semibold text-ink-900">{lesson.title}</span>
                  <span className="block text-[12.5px] leading-5 text-ink-500">{describe(lesson)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div ref={phone} className="scroll-mt-4 lg:sticky lg:top-4">
        <CoursePreview course={course} lessonId={open} onLessonChange={setOpen} />
      </div>
    </div>
  )
}
