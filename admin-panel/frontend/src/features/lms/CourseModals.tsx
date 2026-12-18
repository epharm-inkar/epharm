import { useState } from 'react'
import { Button, Field, Input, Modal, Select, useToast } from '@/ui'
import { IconDownload, IconUpload } from '@/ui/icons'
import type { CourseDto, CourseStatus } from '@/lib/api-types'
import {
  useCreateCourse,
  useImportCoursePackage,
  usePreviewCoursePackage,
  type CoursePackagePreview,
} from '@/lib/queries/lms'
import { describeError } from '@/lib/describeError'

// The course creation and the Excel/ZIP import, moved out of LMSPage on 18.12.2026 unchanged.

export function CreateCourseModal({
  open,
  onClose,
  canPublish = true,
  canConfigureBonus = true,
}: {
  open: boolean
  onClose: () => void
  canPublish?: boolean
  canConfigureBonus?: boolean
}) {
  const toast = useToast()
  const create = useCreateCourse()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [bonus, setBonus] = useState('')
  const [status, setStatus] = useState<CourseStatus>('draft')
  const [error, setError] = useState<string | null>(null)
  const submit = () => {
    if (!title.trim()) return setError('Введите название курса')
    if (status === 'published')
      return setError('Сначала создайте курс как черновик и добавьте хотя бы один урок')
    if ((Number(bonus) || 0) !== 0 && !canConfigureBonus)
      return setError('Нет права на настройку бонуса')
    create.mutate(
      {
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        bonus: Number(bonus) || 0,
        status,
      },
      {
        onSuccess: () => {
          toast.push('Онлайн-курс создан')
          setTitle('')
          setCategory('')
          setDescription('')
          setBonus('')
          setStatus('draft')
          onClose()
        },
        onError: (requestError) => setError(describeError(requestError)),
      },
    )
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Новый онлайн-курс"
      subtitle="Курс можно включить в одну или несколько программ"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button disabled={create.isPending} onClick={submit}>
            Создать
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <div className="rounded-lg bg-surface-danger px-3 py-2 text-[12px] font-semibold text-accent-danger">
            {error}
          </div>
        )}
        <Field label="Название">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus />
        </Field>
        <Field label="Категория" optional>
          <Input value={category} onChange={(event) => setCategory(event.target.value)} />
        </Field>
        <Field label="Описание" optional>
          <textarea
            className="inp min-h-24"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Бонус, ₸">
            <Input
              type="number"
              min={0}
              value={bonus}
              disabled={!canConfigureBonus}
              onChange={(event) => setBonus(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Статус">
          <Select
            value={status}
            disabled
            onChange={(value) => setStatus(value as CourseStatus)}
            options={[{ value: 'draft', label: 'Черновик' }]}
          />
          <p className="mt-1 text-[11px] text-ink-500">
            {canPublish
              ? 'Публикация станет доступна после добавления хотя бы одного урока.'
              : 'Публикация доступна пользователю с соответствующим правом.'}
          </p>
        </Field>
      </div>
    </Modal>
  )
}

export function ImportCourseModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean
  onClose: () => void
  onImported: (course: CourseDto) => void
}) {
  const toast = useToast()
  const importCourse = useImportCoursePackage()
  const previewCourse = usePreviewCoursePackage()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<CoursePackagePreview | null>(null)
  const pending = importCourse.isPending || previewCourse.isPending

  const submit = () => {
    if (!file) return setError('Выберите файл .xlsx или .zip')
    setError(null)
    if (!preview) {
      previewCourse.mutate(file, {
        onSuccess: setPreview,
        onError: (requestError) => setError(describeError(requestError)),
      })
      return
    }
    importCourse.mutate(
      { file, digest: preview.digest },
      {
        onSuccess: ({ course, programId, reused }) => {
          toast.push(
            reused
              ? 'Этот пакет уже импортирован — открыт существующий курс'
              : programId
                ? 'Курс и программа с сертификатом созданы как черновики'
                : 'Курс импортирован как черновик',
          )
          setPreview(null)
          setFile(null)
          onClose()
          onImported(course)
        },
        onError: (requestError) => setError(describeError(requestError)),
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!pending) {
          setPreview(null)
          setFile(null)
          setError(null)
          onClose()
        }
      }}
      title="Импорт курса из Excel или ZIP"
      subtitle="Проверка → предварительный просмотр → черновик"
      width={600}
      footer={
        <>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setPreview(null)
              setFile(null)
              onClose()
            }}
          >
            Отмена
          </Button>
          <Button leading={<IconUpload size={15} />} disabled={!file || pending} onClick={submit}>
            {pending
              ? 'Проверяем и загружаем…'
              : preview
                ? preview.existingCourseId
                  ? 'Открыть существующий курс'
                  : 'Создать черновик'
                : 'Проверить файл'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-surface-danger px-3 py-2 text-[12px] font-semibold text-accent-danger"
          >
            {error}
          </div>
        )}

        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="text-[13px] font-extrabold text-ink-900">Сначала скачайте шаблон</div>
          <div className="mt-1 text-[12px] leading-5 text-ink-600">
            В нём уже есть пример текстового урока и теста. Не меняйте названия листов и столбцов.
          </div>
          <a
            className="btn btn-md btn-outline mt-3 inline-flex w-fit"
            href="/templates/epharm-course-import-template.xlsx"
            download="epharm-course-import-template.xlsx"
          >
            <IconDownload size={15} />
            <span>Скачать шаблон Excel</span>
          </a>
          <a
            className="mt-3 block text-sm font-bold text-teal-700 underline"
            href="/templates/epharm-course-package-example.zip"
            download
          >
            Скачать пример ZIP с материалами
          </a>
        </div>

        <label className="block cursor-pointer rounded-xl border border-dashed border-ink-300 bg-paper-input px-5 py-6 text-center transition hover:border-teal-500 hover:bg-teal-50/40">
          <input
            className="sr-only"
            type="file"
            aria-label="Файл курса"
            disabled={pending}
            accept=".xlsx,.zip,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => {
              setError(null)
              setPreview(null)
              setFile(event.target.files?.[0] ?? null)
            }}
          />
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
            <IconUpload size={20} />
          </span>
          <span className="mt-3 block text-[13px] font-extrabold text-ink-900">
            {file ? file.name : 'Выбрать Excel или ZIP с материалами'}
          </span>
          <span className="mt-1 block text-[11px] text-ink-500">
            Excel до 2 МБ · ZIP до 60 МБ · распакованный пакет до 120 МБ
          </span>
        </label>

        {preview && (
          <section
            aria-label="Предварительный просмотр курса"
            className="rounded-xl border border-teal-200 bg-teal-50/50 p-4"
          >
            <h3 className="font-extrabold text-ink-900">{preview.title}</h3>
            <p className="mt-1 text-sm text-ink-600">
              Уроков: {preview.lessons.length} · Файлов: {preview.files}
            </p>
            <ol className="mt-3 space-y-2 text-sm text-ink-800">
              {preview.lessons.map((lesson, index) => (
                <li key={lesson.code}>
                  {index + 1}. {lesson.title}
                  {lesson.questions > 0 ? ` · Вопросов: ${lesson.questions}` : ''}
                </li>
              ))}
            </ol>
            {preview.createsProgram && !preview.existingCourseId && (
              <p className="mt-3 text-sm">
                Также будет создана программа с настройками сертификата
                {preview.partner ? ` · ${preview.partner}` : ''}.
              </p>
            )}
            {preview.existingCourseId && (
              <p className="mt-3 font-bold">
                Этот пакет уже загружен. Повторный курс создан не будет.
              </p>
            )}
            <p className="mt-3 text-xs text-ink-600">
              Ничего не публикуется и не назначается автоматически.
            </p>
          </section>
        )}

        <div className="grid gap-2 text-[12px] leading-5 text-ink-600 sm:grid-cols-2">
          <div className="rounded-lg bg-paper-input px-3 py-2">
            <strong className="text-ink-800">Что создаётся:</strong> карточка курса, уроки, тесты и
            правильные ответы.
          </div>
          <div className="rounded-lg bg-paper-input px-3 py-2">
            <strong className="text-ink-800">После импорта:</strong> откроется черновик с
            материалами. Публикация и назначение выполняются отдельно после проверки.
          </div>
        </div>
      </div>
    </Modal>
  )
}

