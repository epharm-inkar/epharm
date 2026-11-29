// What the pharmacist counts as one lesson. A course often comes as «video, then its mini-test»: two
// records, one lesson to a person. Grigoriy, 29.11.2026, on the Petrovax course: «урок один из семнадцати…
// очень много… просто говорить, что вот в первый урок входит видео и тест». A mini-test (`quiz`) right
// after a lesson that is not a test joins that lesson; the final test (`test`) and everything else stand alone.

export type GroupableLesson = { id: string; kind?: string | null }

export type LessonGroups = {
  /** 1-based lesson number of every record, by its id. */
  numberOf: Record<string, number>
  /** True for a mini-test that belongs to the lesson before it. */
  joined: Record<string, boolean>
  /** How many lessons a person sees. */
  total: number
}

const isTest = (kind?: string | null) => kind === 'quiz' || kind === 'test'

export function lessonGroups(lessons: readonly GroupableLesson[]): LessonGroups {
  const numberOf: Record<string, number> = {}
  const joined: Record<string, boolean> = {}
  let total = 0
  lessons.forEach((lesson, index) => {
    const previous = index > 0 ? lessons[index - 1] : undefined
    const joins =
      lesson.kind === 'quiz' && !!previous && !isTest(previous.kind) && !joined[previous.id]
    if (!joins) total += 1
    numberOf[lesson.id] = total
    joined[lesson.id] = joins
  })
  return { numberOf, joined, total }
}

/** The i18n key for «N уроков · M мин» with the Russian plural form of «урок» (1 урок, 2 урока, 5 уроков). */
export function lessonCountKey(count: number): string {
  const tens = count % 100
  const ones = count % 10
  if (tens >= 11 && tens <= 14) return '{count} уроков · {minutes} мин'
  if (ones === 1) return '{count} урок · {minutes} мин'
  if (ones >= 2 && ones <= 4) return '{count} урока · {minutes} мин'
  return '{count} уроков · {minutes} мин'
}

/** Lessons finished: a lesson counts when every record in it is done. */
export function lessonGroupsDone<T extends GroupableLesson>(
  lessons: readonly T[],
  isDone: (lesson: T) => boolean,
): number {
  const { numberOf } = lessonGroups(lessons)
  const open = new Set<number>()
  const seen = new Set<number>()
  for (const lesson of lessons) {
    seen.add(numberOf[lesson.id])
    if (!isDone(lesson)) open.add(numberOf[lesson.id])
  }
  return seen.size - open.size
}
