import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastHost } from '@/ui'
import type {
  CourseDto,
  OfflineEventDto,
  PharmacistDto,
  TrainingAssignmentDto,
  TrainingCertificateDto,
  TrainingDashboardDto,
  TrainingProgramDto,
} from '@/lib/api-types'
import { USERS } from '@/mocks/fixtures'
import { useUiStore } from '@/app/store'
import LMSPage from './LMSPage'

// jsdom does not implement scrolling in the preview frame's own window and says so on every screen.
vi.mock('@/features/learner/course/frameWindow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/learner/course/frameWindow')>()),
  scrollToTopOf: vi.fn(),
}))
const exportCaps = vi.hoisted(() => ({
  isSuccess: true,
  isFetchedAfterMount: true,
  isError: false,
  data: { managed: false } as
    { managed: boolean; trainingActions?: Record<string, boolean> } | undefined,
  canExportTrainingCourses: false,
  canExportTrainingPrograms: false,
  canExportTrainingAssignments: false,
  canExportTrainingResults: false,
}))
vi.mock('@/app/useAdministrativeCapabilities', () => ({
  useAdministrativeCapabilities: () => exportCaps,
}))

const lmsHooks = vi.hoisted(() => ({
  useCourses: vi.fn(),
  useCourse: vi.fn(),
  useCreateCourse: vi.fn(),
  useImportCoursePackage: vi.fn(),
  usePreviewCoursePackage: vi.fn(),
  useUpdateCourse: vi.fn(),
  useDeleteCourse: vi.fn(),
  useCreateCourseLesson: vi.fn(),
  useUpdateCourseLesson: vi.fn(),
  useDeleteCourseLesson: vi.fn(),
  useReorderCourseLessons: vi.fn(),
  useUploadCourseLessonVideo: vi.fn(),
  useUploadCourseLessonAttachment: vi.fn(),
  useDeleteCourseLessonAttachment: vi.fn(),
  useTrainingDashboard: vi.fn(),
  useTrainingPharmacists: vi.fn(),
  useTrainingPrograms: vi.fn(),
  useTrainingAssignments: vi.fn(),
  useTrainingAssignmentPage: vi.fn(),
  useOfflineEvents: vi.fn(),
  useTrainingCertificates: vi.fn(),
  useUpdateTrainingProgram: vi.fn(),
  useUploadTrainingCertificateAsset: vi.fn(),
  useUploadTrainingProgramCover: vi.fn(),
  useCreateTrainingProgram: vi.fn(),
  useCreateTrainingAssignments: vi.fn(),
  useCreateOfflineEvent: vi.fn(),
  useUpdateOfflineEvent: vi.fn(),
  useEventParticipants: vi.fn(),
  useTrainingEventQr: vi.fn(),
  useMarkAttendance: vi.fn(),
  useRecordAssessmentResult: vi.fn(),
  useChangeAssignmentFormat: vi.fn(),
  useAssignmentFormatHistory: vi.fn(),
  downloadTrainingAssignments: vi.fn(),
}))

vi.mock('@/lib/queries/lms', () => lmsHooks)
// Training roles get 403 on the HQ network list: the page must never ask for it (26.11.2026).
const pharmacyHooks = vi.hoisted(() => ({ usePharmacies: vi.fn(() => ({ data: [] })) }))
vi.mock('@/lib/queries/pharmacies', () => pharmacyHooks)
vi.mock('qrcode', () => ({
  default: {
    toCanvas: vi.fn().mockResolvedValue(undefined),
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,qr'),
  },
}))

const queryResult = <T,>(data: T) => ({
  data,
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
})

const mutationResult = (mutate = vi.fn(), mutateAsync = vi.fn().mockResolvedValue(undefined)) => ({
  mutate,
  mutateAsync,
  isPending: false,
})

const dashboard: TrainingDashboardDto = {
  activePrograms: 2,
  totalAssignments: 10,
  notStarted: 3,
  inProgress: 4,
  completed: 3,
  overdue: 1,
  completionRatePct: 30,
  averageScore: 91,
  certificates: 3,
  rewardsIssued: 2250,
  attendanceConfirmed: 2,
  noShows: 1,
  byFormat: { online: 6, hybrid: 2, offline: 2 },
  capabilities: {
    canManagePrograms: true,
    canManageAssignments: true,
    canManageEvents: true,
    canMarkAttendance: true,
    canAdjustRewards: false,
    canRecordResults: true,
    canManagePreferences: true,
    canExport: true,
    regionalScope: [],
  },
}

const program: TrainingProgramDto = {
  id: 'program-1',
  name: 'Кардиология: продукты INKAR',
  shortDescription: 'Основы категории',
  description: '',
  coverUrl: null,
  certificateEpharmLogoUrl: null,
  certificatePartnerLogoUrl: null,
  certificateSignerName: 'Руководитель учебного центра',
  certificateValidityMonths: 36,
  certificateTemplate: 'modern_ribbon',
  category: 'Кардиология',
  manufacturer: 'INKAR',
  brand: 'Brand',
  product: '',
  language: 'ru',
  managerId: null,
  managerName: null,
  allowedFormats: ['online', 'hybrid'],
  startsAt: null,
  endsAt: null,
  normativeDays: 14,
  tags: [],
  status: 'published',
  version: 1,
  versionId: 'version-1',
  onlineCourseId: 'course-1',
  passingScore: 80,
  maxAttempts: 3,
  completionBonus: 750,
  stages: [
    {
      id: 'stage-1',
      key: 'online',
      type: 'online_course',
      title: 'Онлайн-курс',
      order: 0,
      required: true,
      unlockAfterKey: null,
      deadlineDays: null,
      passingScore: null,
      maxAttempts: null,
      bonus: 0,
      manualReview: false,
      applicableFormats: ['online', 'hybrid'],
      contentUrl: 'https://content.inkar.kz/course-1',
    },
  ],
  assignments: 10,
  completedAssignments: 4,
  startedAssignments: 3,
  createdAt: '2026-08-01T08:00:00Z',
  updatedAt: '2026-08-01T08:00:00Z',
}

const course: CourseDto = {
  id: 'course-1',
  title: 'Основы категории',
  description: 'Базовый курс по категории',
  status: 'published',
  category: 'Кардиология',
  lessons: 4,
  durationMin: 35,
  enrolled: 10,
  completed: 3,
  bonus: 0,
  lessonItems: [
    {
      id: 'lesson-1',
      title: 'Введение',
      description: 'Основные понятия',
      content: 'Текст урока',
      kind: 'video',
      videoUrl: 'https://epharm.inkar.kz/s3/course.mp4',
      attachments: [
        {
          id: 'attachment-1',
          title: 'Памятка фармацевта',
          fileName: 'handout.pdf',
          contentType: 'application/pdf',
          mediaUrl: 'https://epharm.inkar.kz/s3/handout.pdf',
          sizeBytes: 2048,
          createdAt: '2026-08-01T08:00:00Z',
          kind: 'document',
        },
      ],
      durationMin: 8,
      order: 0,
      createdAt: '2026-08-01T08:00:00Z',
      updatedAt: '2026-08-01T08:00:00Z',
    },
  ],
  createdAt: '2026-08-01T08:00:00Z',
  updatedAt: '2026-08-01T08:00:00Z',
}

const offlineEvent: OfflineEventDto = {
  id: 'event-1',
  programId: program.id,
  programVersionId: program.versionId,
  programName: program.name,
  title: 'Очный семинар',
  eventType: 'seminar',
  startsAt: '2026-08-10T08:00:00Z',
  endsAt: '2026-08-10T10:00:00Z',
  timezone: 'Asia/Almaty',
  region: 'Алматы',
  city: 'Алматы',
  address: 'Ауэзова 134',
  mapUrl: null,
  trainerId: null,
  trainerName: null,
  organizer: 'INKAR',
  capacity: 20,
  occupied: 1,
  registrationDeadline: '2026-08-09T08:00:00Z',
  status: 'registration',
  materialsUrl: null,
  comment: '',
  createdAt: '2026-08-01T08:00:00Z',
  updatedAt: '2026-08-01T08:00:00Z',
}

const pharmacist: PharmacistDto = {
  id: 'ph-1',
  name: 'Айжан Садыкова',
  iin: '900101400001',
  phone: '+77070000001',
  pharmacyId: 'store-1',
  pharmacyName: 'Ауэзова 134',
  city: 'Алматы',
  tier: 'Silver',
  receipts30d: 0,
  rulesAccepted30d: 0,
  earned30d: 0,
  balance: 0,
  coursesDone: 0,
  coursesTotal: 0,
  status: 'active',
  joinedAt: '2026-08-01',
  createdAt: '2026-08-01T08:00:00Z',
  updatedAt: '2026-08-01T08:00:00Z',
}

const assignment: TrainingAssignmentDto = {
  id: 'assignment-1',
  programId: program.id,
  programVersionId: program.versionId,
  programVersion: program.version,
  programName: program.name,
  programShortDescription: program.shortDescription,
  coverUrl: null,
  pharmacistId: pharmacist.id,
  pharmacistName: pharmacist.name,
  pharmacyName: pharmacist.pharmacyName,
  city: pharmacist.city,
  format: 'online',
  status: 'not_started',
  priority: 'normal',
  required: true,
  event: null,
  startsAt: null,
  dueAt: null,
  progressPct: 0,
  score: null,
  startedAt: null,
  completedAt: null,
  stages: [],
  certificate: null,
  reward: null,
  createdAt: '2026-08-01T08:00:00Z',
  updatedAt: '2026-08-01T08:00:00Z',
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(exportCaps, {
    isSuccess: true,
    isFetchedAfterMount: true,
    isError: false,
    data: { managed: false },
    canExportTrainingCourses: false,
    canExportTrainingPrograms: false,
    canExportTrainingAssignments: false,
    canExportTrainingResults: false,
  })
  // Component-level scenarios exercise the legacy HQ tab bar. The dedicated
  // training-workspace behavior is covered separately below and in Sidebar/E2E.
  useUiStore.setState({ authedUser: { ...USERS.lms, role: 'SYSTEM_ADMIN' } })
  lmsHooks.useTrainingDashboard.mockReturnValue(queryResult(dashboard))
  lmsHooks.useTrainingPrograms.mockReturnValue(queryResult([program]))
  lmsHooks.useTrainingAssignments.mockReturnValue(queryResult([] as TrainingAssignmentDto[]))
  lmsHooks.useTrainingAssignmentPage.mockReturnValue(
    queryResult({
      items: [] as TrainingAssignmentDto[],
      total: 0,
      page: 0,
      size: 25,
      totalPages: 0,
    }),
  )
  lmsHooks.useOfflineEvents.mockReturnValue(queryResult([] as OfflineEventDto[]))
  lmsHooks.useTrainingCertificates.mockReturnValue(queryResult([]))
  lmsHooks.useCourses.mockReturnValue(queryResult([course]))
  lmsHooks.useCourse.mockReturnValue(queryResult(course))
  lmsHooks.useEventParticipants.mockReturnValue(queryResult([]))
  lmsHooks.useTrainingEventQr.mockReturnValue(
    queryResult({
      eventId: offlineEvent.id,
      token: '8e23c62e-497c-49b3-ae84-35491fdf40a7',
      payload: 'epharm://training/check-in/8e23c62e-497c-49b3-ae84-35491fdf40a7',
    }),
  )
  lmsHooks.useTrainingPharmacists.mockReturnValue(queryResult([pharmacist]))
  lmsHooks.useCreateCourse.mockReturnValue(mutationResult())
  lmsHooks.useImportCoursePackage.mockReturnValue(mutationResult())
  lmsHooks.usePreviewCoursePackage.mockReturnValue(mutationResult())
  lmsHooks.useUpdateCourse.mockReturnValue(mutationResult())
  lmsHooks.useDeleteCourse.mockReturnValue(mutationResult())
  lmsHooks.useCreateCourseLesson.mockReturnValue(mutationResult())
  lmsHooks.useUpdateCourseLesson.mockReturnValue(mutationResult())
  lmsHooks.useDeleteCourseLesson.mockReturnValue(mutationResult())
  lmsHooks.useReorderCourseLessons.mockReturnValue(mutationResult())
  lmsHooks.useUploadCourseLessonVideo.mockReturnValue(mutationResult())
  lmsHooks.useUploadCourseLessonAttachment.mockReturnValue(mutationResult())
  lmsHooks.useDeleteCourseLessonAttachment.mockReturnValue(mutationResult())
  lmsHooks.useUpdateTrainingProgram.mockReturnValue(mutationResult())
  lmsHooks.useUploadTrainingCertificateAsset.mockReturnValue(mutationResult())
  lmsHooks.useUploadTrainingProgramCover.mockReturnValue(mutationResult())
  lmsHooks.useCreateTrainingProgram.mockReturnValue(mutationResult())
  lmsHooks.useCreateTrainingAssignments.mockReturnValue(mutationResult())
  lmsHooks.useCreateOfflineEvent.mockReturnValue(mutationResult())
  lmsHooks.useUpdateOfflineEvent.mockReturnValue(mutationResult())
  lmsHooks.useMarkAttendance.mockReturnValue(mutationResult())
  lmsHooks.useRecordAssessmentResult.mockReturnValue(mutationResult())
  lmsHooks.useChangeAssignmentFormat.mockReturnValue(mutationResult())
  lmsHooks.useAssignmentFormatHistory.mockReturnValue(queryResult([]))
  lmsHooks.downloadTrainingAssignments.mockResolvedValue(new Blob(['report']))
})

function certificate(
  overrides: Partial<TrainingCertificateDto> = {},
): TrainingCertificateDto {
  return {
    id: 'certificate-1',
    number: 'EPH-2026-0001',
    assignmentId: assignment.id,
    pharmacistId: pharmacist.id,
    pharmacistName: pharmacist.name,
    programName: program.name,
    format: 'online',
    issuedAt: '2026-11-04T08:00:00Z',
    expiresAt: null,
    score: 90,
    signerName: 'Руководитель учебного центра',
    status: 'valid',
    verificationToken: 'certificate-token',
    pdfUrl: null,
    ...overrides,
  }
}

function renderPage(initialEntry = '/lms') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToastHost>
          <LMSPage />
        </ToastHost>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Обучение — операционный раздел', () => {
  it('MANAGED create-only открывает курс фармацевтам, не выдавая настройки или публикацию', async () => {
    exportCaps.data = { managed: true, trainingActions: { 'programs.create': true } }
    lmsHooks.useTrainingDashboard.mockReturnValue(
      queryResult({
        ...dashboard,
        capabilities: { ...dashboard.capabilities, canManagePrograms: false },
      }),
    )
    lmsHooks.useTrainingPrograms.mockReturnValue(queryResult([] as TrainingProgramDto[]))
    renderPage()
    expect(screen.queryByRole('button', { name: 'Настройки' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Открыть фармацевтам' }))
    expect(screen.getByRole('combobox', { name: 'Статус программы' })).toBeDisabled()
  })

  it('MANAGED edit-only правит настройки черновика, но не открывает новые курсы и не создаёт курсы', () => {
    exportCaps.data = { managed: true, trainingActions: { 'programs.edit': true } }
    lmsHooks.useTrainingPrograms.mockReturnValue(queryResult([{ ...program, status: 'draft' }]))
    renderPage()
    expect(screen.getByRole('button', { name: 'Настройки' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Открыть фармацевтам' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Новый курс' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Назначить' })).not.toBeInTheDocument()
  })

  it('upload-only загружает материал существующего урока без скрытого PATCH содержания', async () => {
    exportCaps.data = {
      managed: true,
      trainingActions: { 'courses.view': true, 'courses.upload': true, 'courses.publish': true },
    }
    const upload = vi.fn().mockResolvedValue(course)
    const edit = vi.fn()
    lmsHooks.useUploadCourseLessonAttachment.mockReturnValue(mutationResult(vi.fn(), upload))
    lmsHooks.useUpdateCourseLesson.mockReturnValue(mutationResult(vi.fn(), edit))
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    expect(screen.queryByRole('button', { name: 'Добавить урок' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Сохранить курс' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /1\. Введение/ }))
    const editor = screen.getByRole('dialog', { name: 'Введение' })
    const picker = editor.querySelector('input[type="file"][multiple]') as HTMLInputElement
    expect(picker).toBeEnabled()
    const file = new File(['synthetic-only'], 'handout.pdf', { type: 'application/pdf' })
    await user.upload(picker, file)
    await user.click(within(editor).getByRole('button', { name: 'Загрузить материалы' }))
    await waitFor(() =>
      expect(upload).toHaveBeenCalledExactlyOnceWith({
        courseId: course.id,
        lessonId: 'lesson-1',
        file,
      }),
    )
    expect(edit).not.toHaveBeenCalled()
  })

  it('не применяет закэшированные MANAGED actions до свежей загрузки прав', () => {
    exportCaps.data = { managed: true, trainingActions: { 'programs.create': true } }
    exportCaps.isFetchedAfterMount = false
    lmsHooks.useTrainingPrograms.mockReturnValue(queryResult([] as TrainingProgramDto[]))
    renderPage()
    expect(screen.queryByRole('button', { name: 'Открыть фармацевтам' })).not.toBeInTheDocument()
  })

  it('карточка курса: доля прошедших крупно, сертификаты и бонус (17.12.2026)', () => {
    lmsHooks.useTrainingCertificates.mockReturnValue(
      queryResult([
        certificate({ id: 'c-1', issuedAt: new Date().toISOString() }),
        certificate({ id: 'c-2', issuedAt: '2026-01-04T08:00:00Z' }),
        certificate({ id: 'c-3', programName: 'Другой курс' }),
      ]),
    )
    renderPage()
    const card = screen.getByTestId('course-card')
    expect(within(card).getByRole('heading', { name: 'Основы категории' })).toBeInTheDocument()
    expect(within(card).getByText('40%')).toBeInTheDocument()
    expect(within(card).getByText('прошли · 4 из 10')).toBeInTheDocument()
    expect(within(card).getByText('Сертификатов 2 · за неделю +1')).toBeInTheDocument()
    expect(within(card).getByText(/бонус 750/)).toBeInTheDocument()
    expect(within(card).getByText('Идёт')).toBeInTheDocument()
    // The removed sections are not on the page any more.
    ;['Дашборд', 'Программы', 'Назначения', 'Ещё'].forEach((name) =>
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument(),
    )
  })

  it('старые ссылки на убранные вкладки открывают курсы', () => {
    renderPage('/lms?tab=assignments')
    expect(screen.getByRole('heading', { level: 1, name: 'Курсы' })).toBeInTheDocument()
    expect(screen.getByTestId('course-cards')).toBeInTheDocument()
  })

  it('предлагает шаблон и проверяет Excel до создания курса', async () => {
    const mutate = vi.fn()
    lmsHooks.usePreviewCoursePackage.mockReturnValue(mutationResult(mutate))
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')

    await user.click(screen.getByRole('button', { name: 'Импорт из Excel' }))
    const dialog = screen.getByRole('dialog', { name: 'Импорт курса из Excel или ZIP' })
    expect(within(dialog).getByRole('link', { name: 'Скачать шаблон Excel' })).toHaveAttribute(
      'href',
      '/templates/epharm-course-import-template.xlsx',
    )
    const file = new File(['xlsx'], 'course.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    await user.upload(within(dialog).getByLabelText('Файл курса'), file)
    await user.click(within(dialog).getByRole('button', { name: 'Проверить файл' }))
    expect(mutate).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    )
  })

  it('открывает содержание онлайн-курса и показывает видеоуроки', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))

    expect(screen.getByTestId('course-editor')).toBeInTheDocument()
    expect(screen.getByText(/Введение/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Добавить урок' })).toBeInTheDocument()
    expect(screen.getByText('1 вложений')).toBeInTheDocument()
    // What the lesson holds is one line; the player and the raw text are not dumped into the list.
    expect(screen.getByText('Видео загружено')).toBeInTheDocument()
    expect(screen.getByText('Текст: 11 зн.')).toBeInTheDocument()
    expect(screen.queryByText('Текст урока')).not.toBeInTheDocument()
    expect(document.querySelector('video')).toBeNull()
  })

  it('позволяет выбрать все поддерживаемые аудиовложения урока', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    await user.click(screen.getByRole('button', { name: 'Редактировать урок Введение' }))

    const editor = screen.getByRole('dialog', { name: 'Редактировать урок' })
    const picker = editor.querySelector('input[type="file"][multiple]') as HTMLInputElement | null
    expect(picker).not.toBeNull()
    expect(picker?.accept).toContain('audio/*')
    expect(picker?.accept).toContain('.aac')
    expect(picker?.accept).toContain('.ogg')
  })

  it('создаёт полноценный тест с вопросами и проходным баллом', async () => {
    const createLesson = vi.fn().mockResolvedValue({
      ...course,
      lessonItems: [
        ...course.lessonItems,
        {
          id: 'quiz-new',
          title: 'Итоговый тест',
          description: '',
          content: '',
          kind: 'quiz',
          videoUrl: null,
          externalUrl: null,
          required: true,
          minimumWatchPct: null,
          quizPassingScore: 80,
          quizQuestions: [],
          attachments: [],
          durationMin: 0,
          order: 1,
          createdAt: '2026-08-01T08:00:00Z',
          updatedAt: '2026-08-01T08:00:00Z',
        },
      ],
    })
    lmsHooks.useCreateCourseLesson.mockReturnValue(mutationResult(vi.fn(), createLesson))
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    await user.click(screen.getByRole('button', { name: 'Добавить урок' }))

    const lessonDialog = screen.getByRole('dialog', { name: 'Новый урок' })
    await user.type(within(lessonDialog).getByLabelText('Название'), 'Итоговый тест')
    await user.selectOptions(within(lessonDialog).getByLabelText('Тип урока'), 'quiz')
    await user.type(within(lessonDialog).getByLabelText('Вопрос 1'), 'Когда принимать препарат?')
    await user.type(within(lessonDialog).getByPlaceholderText('Вариант 1'), 'До еды')
    await user.type(within(lessonDialog).getByPlaceholderText('Вариант 2'), 'После еды')
    await user.click(within(lessonDialog).getByRole('radio', { name: 'Правильный ответ 2' }))
    await user.click(within(lessonDialog).getByRole('button', { name: 'Сохранить урок' }))

    expect(createLesson).toHaveBeenCalledWith(
      expect.objectContaining({
        courseId: course.id,
        lesson: expect.objectContaining({
          title: 'Итоговый тест',
          kind: 'quiz',
          required: true,
          quizPassingScore: 80,
          quizQuestions: [
            expect.objectContaining({
              prompt: 'Когда принимать препарат?',
              options: ['До еды', 'После еды'],
              correctOption: 1,
            }),
          ],
        }),
      }),
    )
  })

  it('создаёт live-урок с расписанием и HTTPS-трансляцией', async () => {
    const createLesson = vi.fn().mockResolvedValue({
      ...course,
      lessonItems: [...course.lessonItems, { id: 'lesson-live' }],
    })
    lmsHooks.useCreateCourseLesson.mockReturnValue(mutationResult(vi.fn(), createLesson))
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    await user.click(screen.getByRole('button', { name: 'Добавить урок' }))

    const editor = screen.getByRole('dialog', { name: 'Новый урок' })
    await user.type(within(editor).getByLabelText('Название'), 'Прямой эфир')
    await user.selectOptions(within(editor).getByLabelText('Тип урока'), 'live')
    expect((within(editor).getByLabelText('Начало') as HTMLInputElement).value).not.toBe('')
    await user.type(
      within(editor).getByLabelText(/Ссылка на трансляцию/),
      'https://www.youtube.com/watch?v=demo123',
    )
    await user.click(within(editor).getByRole('button', { name: 'Сохранить урок' }))

    expect(createLesson).toHaveBeenCalledWith(
      expect.objectContaining({
        courseId: course.id,
        lesson: expect.objectContaining({
          title: 'Прямой эфир',
          kind: 'live',
          liveProvider: 'custom',
          liveStartAt: expect.any(String),
          externalUrl: 'https://www.youtube.com/watch?v=demo123',
        }),
      }),
    )
    expect(createLesson.mock.calls[0][0].lesson).not.toHaveProperty('liveStatus')
  })

  it.each([
    ['live', 'В эфире'],
    ['ended', 'Завершён'],
  ] as const)(
    'не меняет статус и расписание %s-урока при обычном сохранении',
    async (status, statusLabel) => {
      const updateLesson = vi.fn().mockResolvedValue(course)
      lmsHooks.useUpdateCourseLesson.mockReturnValue(mutationResult(vi.fn(), updateLesson))
      lmsHooks.useCourse.mockReturnValue(
        queryResult({
          ...course,
          lessonItems: [
            {
              ...course.lessonItems[0],
              title: 'Прямой эфир',
              kind: 'live',
              videoUrl: null,
              externalUrl: 'https://www.youtube.com/watch?v=demo123',
              liveProvider: 'youtube',
              liveStatus: status,
              liveStartAt: '2026-10-15T14:00:29Z',
              liveEndAt: status === 'ended' ? '2026-10-15T15:00:47Z' : null,
              livePolls: [],
            },
          ],
        }),
      )
      const user = userEvent.setup()
      renderPage('/lms?tab=courses')
      await user.click(screen.getByRole('button', { name: 'Основы категории' }))
      await user.click(screen.getByRole('button', { name: /1\. Прямой эфир/ }))

      const editor = screen.getByRole('dialog', { name: 'Редактировать урок' })
      expect(within(editor).queryByRole('combobox', { name: 'Статус' })).not.toBeInTheDocument()
      expect(within(editor).getByText(statusLabel)).toBeInTheDocument()
      expect(within(editor).getByLabelText('Начало')).toBeDisabled()
      expect(within(editor).getByLabelText(/Окончание/)).toBeDisabled()
      await user.click(within(editor).getByRole('button', { name: 'Сохранить урок' }))

      expect(updateLesson).toHaveBeenCalled()
      const patch = updateLesson.mock.calls[0][0].patch
      expect(patch).not.toHaveProperty('liveStatus')
      expect(patch).not.toHaveProperty('liveStartAt')
      expect(patch).not.toHaveProperty('liveEndAt')
      expect(patch).not.toHaveProperty('clearLiveSchedule')
    },
  )

  it('показывает прикрепленные материалы в редакторе урока', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    await user.click(screen.getByRole('button', { name: /1\. Введение/ }))

    expect(screen.getByText('Уже прикреплено')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Памятка фармацевта' })).toHaveAttribute(
      'href',
      'https://epharm.inkar.kz/s3/handout.pdf',
    )
    expect(
      screen.getByRole('button', { name: 'Удалить материал Памятка фармацевта' }),
    ).toBeInTheDocument()
  })

  it('разрешает роли только на чтение открыть курс без кнопок редактирования', async () => {
    useUiStore.setState({ authedUser: USERS.bauyrzhan })
    lmsHooks.useTrainingDashboard.mockReturnValue(
      queryResult({
        ...dashboard,
        capabilities: {
          ...dashboard.capabilities,
          canManagePrograms: false,
        },
      }),
    )
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))

    expect(screen.getByTestId('course-editor')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить урок' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Сохранить курс' })).not.toBeInTheDocument()
  })

  it('скрывает управляющие действия для роли только на чтение', () => {
    useUiStore.setState({ authedUser: USERS.bauyrzhan })
    lmsHooks.useTrainingDashboard.mockReturnValue(
      queryResult({
        ...dashboard,
        capabilities: {
          ...dashboard.capabilities,
          canManagePrograms: false,
          canManageAssignments: false,
          canManageEvents: false,
          canMarkAttendance: false,
          canAdjustRewards: false,
          canRecordResults: false,
          canManagePreferences: false,
          canExport: true,
        },
      }),
    )
    renderPage()
    ;['Новый курс', 'Настройки', 'Назначить', 'Открыть фармацевтам'].forEach((name) =>
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: 'Уроки' })).toBeInTheDocument()
    expect(screen.getByTestId('training-read-only')).toHaveTextContent('Только просмотр')
    // рядом с плашкой стоит «?»: почему нельзя править и кто может
    expect(screen.getByRole('button', { name: 'Что это? Только просмотр' })).toHaveAccessibleDescription(
      /Править могут системный администратор и руководитель обучения/,
    )
  })

  it('HQ_HEAD не может открыть модалку назначения через прямую ссылку', () => {
    useUiStore.setState({ authedUser: USERS.bauyrzhan })
    lmsHooks.useTrainingDashboard.mockReturnValue(
      queryResult({
        ...dashboard,
        capabilities: {
          ...dashboard.capabilities,
          canManagePrograms: false,
          canManageAssignments: false,
          canManageEvents: false,
          canMarkAttendance: false,
          canAdjustRewards: false,
          canRecordResults: false,
          canManagePreferences: false,
          canExport: true,
        },
      }),
    )

    renderPage('/lms?action=assign&pharmacists=ph-1')

    expect(screen.queryByRole('dialog', { name: 'Назначить обучение' })).not.toBeInTheDocument()
  })

  it('сохраняет настройки сертификата только для управляющей роли', async () => {
    const mutate = vi.fn()
    lmsHooks.useUpdateTrainingProgram.mockReturnValue(mutationResult(mutate))
    const user = userEvent.setup()
    renderPage('/lms?tab=certificates')

    await user.click(screen.getByRole('button', { name: 'Вид сертификата' }))
    const dialog = screen.getByRole('dialog', { name: 'Редактор сертификата' })
    expect(within(dialog).getByTestId('certificate-preview')).toHaveTextContent(program.name)
    expect(within(dialog).getByText('QR-код появится на выданном сертификате')).toBeInTheDocument()
    await user.clear(within(dialog).getByLabelText('Подписант'))
    await user.type(within(dialog).getByLabelText('Подписант'), 'Директор учебного центра')
    await user.clear(within(dialog).getByLabelText(/Срок действия/))
    await user.type(within(dialog).getByLabelText(/Срок действия/), '24')
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить шаблон' }))

    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: program.id,
        patch: expect.objectContaining({
          certificateSignerName: 'Директор учебного центра',
          certificateValidityMonths: 24,
          clearCertificateEpharmLogoUrl: true,
          clearCertificatePartnerLogoUrl: true,
        }),
      }),
      expect.any(Object),
    )
  })

  it('явно показывает отсутствие оценки и время выдачи сертификата', () => {
    lmsHooks.useTrainingCertificates.mockReturnValue(
      queryResult([certificate({ issuedAt: '2026-11-04T08:00:00Z', score: null })]),
    )
    renderPage('/lms?tab=certificates')
    const table = screen.getByTestId('training-certificates-table')
    expect(within(table).getByText('—')).toBeInTheDocument()
    // Не только дата, но и время выдачи (27.11.2026).
    expect(within(table).getByText(/^04\.11\.2026, \d{2}:\d{2}$/)).toBeInTheDocument()
  })

  it('помечает недействительный сертификат рядом с номером', () => {
    lmsHooks.useTrainingCertificates.mockReturnValue(
      queryResult([
        certificate({ id: 'c-2', number: 'EPH-2026-0002', status: 'expired', score: 90 }),
        certificate({ id: 'c-3', number: 'EPH-2026-0003' }),
      ]),
    )
    renderPage('/lms?tab=certificates')
    const table = screen.getByTestId('training-certificates-table')
    expect(within(table).getAllByText('Срок истёк')).toHaveLength(1)
    expect(within(table).queryByText('Действителен')).not.toBeInTheDocument()
  })

  it('умный поиск сертификата: номер, фамилия, курс, дата; фильтры и страницы по 25', async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      certificate({
        id: `c-${index}`,
        number: `EPH-2026-${String(index + 1).padStart(4, '0')}`,
        pharmacistName: index === 7 ? 'Ерлан Жумабаев' : pharmacist.name,
        programName: index < 5 ? 'Пожарная безопасность' : program.name,
        issuedAt: index === 3 ? '2026-10-15T08:00:00Z' : '2026-11-04T08:00:00Z',
      }),
    )
    lmsHooks.useTrainingCertificates.mockReturnValue(queryResult(many))
    const user = userEvent.setup()
    renderPage('/lms?tab=certificates')
    const rows = () =>
      within(screen.getByTestId('training-certificates-table')).getAllByRole('row').length - 1
    expect(rows()).toBe(25)
    expect(screen.getByTestId('certificates-range')).toHaveTextContent('1–25 из 30')
    await user.click(screen.getByRole('button', { name: 'Следующая страница' }))
    expect(rows()).toBe(5)

    const search = screen.getByPlaceholderText('Номер, фармацевт, курс или дата выдачи')
    await user.type(search, 'eph-2026-0012')
    await waitFor(() => expect(rows()).toBe(1))
    await user.clear(search)
    await user.type(search, 'жумабаев')
    await waitFor(() =>
      expect(
        within(screen.getByTestId('training-certificates-table')).getByText('Ерлан Жумабаев'),
      ).toBeInTheDocument(),
    )
    // The phone list shows the same page of results.
    expect(
      within(screen.getByTestId('training-certificates-list')).getByText('Ерлан Жумабаев'),
    ).toBeInTheDocument()
    expect(rows()).toBe(1)
    await user.clear(search)
    await user.type(search, '15.10.2026')
    await waitFor(() => expect(rows()).toBe(1))
    await user.clear(search)
    await user.type(search, 'пожарная 0004')
    await waitFor(() => expect(rows()).toBe(1))
    await user.clear(search)

    await user.selectOptions(screen.getByLabelText('Курс'), 'Пожарная безопасность')
    await waitFor(() => expect(rows()).toBe(5))
    await user.type(search, 'нет такого')
    expect(await screen.findByText('Ничего не нашлось')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Сбросить поиск' }))
    await waitFor(() => expect(rows()).toBe(25))
  })

  it('сортировка сертификатов по заголовку: по убыванию, по возрастанию, выключена', async () => {
    lmsHooks.useTrainingCertificates.mockReturnValue(
      queryResult([
        certificate({ id: 'a', number: 'EPH-B', score: 70 }),
        certificate({ id: 'b', number: 'EPH-A', score: 95 }),
        certificate({ id: 'c', number: 'EPH-C', score: 80 }),
      ]),
    )
    const user = userEvent.setup()
    renderPage('/lms?tab=certificates')
    const numbers = () =>
      within(screen.getByTestId('training-certificates-table'))
        .getAllByText(/^EPH-[ABC]$/)
        .map((cell) => cell.textContent)
    const score = screen.getByRole('button', { name: 'Балл' })
    await user.click(score)
    expect(numbers()).toEqual(['EPH-A', 'EPH-C', 'EPH-B'])
    expect(screen.getByRole('columnheader', { name: /Балл/ })).toHaveAttribute('aria-sort', 'descending')
    await user.click(score)
    expect(numbers()).toEqual(['EPH-B', 'EPH-C', 'EPH-A'])
    await user.click(score)
    expect(numbers()).toEqual(['EPH-B', 'EPH-A', 'EPH-C'])
    expect(screen.getByRole('columnheader', { name: /Балл/ })).toHaveAttribute('aria-sort', 'none')
  })

  it('учебная роль не запрашивает реестр аптек HQ', () => {
    useUiStore.setState({ authedUser: USERS.lms })
    renderPage()
    expect(pharmacyHooks.usePharmacies).not.toHaveBeenCalled()
  })

  it('не показывает редактор сертификата роли только для чтения', () => {
    useUiStore.setState({ authedUser: USERS.bauyrzhan })
    lmsHooks.useTrainingDashboard.mockReturnValue(
      queryResult({
        ...dashboard,
        capabilities: { ...dashboard.capabilities, canManagePrograms: false },
      }),
    )
    renderPage('/lms?tab=certificates')
    expect(screen.queryByRole('button', { name: 'Вид сертификата' })).not.toBeInTheDocument()
  })

  it('открывает курс фармацевтам: настройки с этим курсом и его названием', async () => {
    const mutate = vi.fn()
    lmsHooks.useCreateTrainingProgram.mockReturnValue(mutationResult(mutate))
    lmsHooks.useTrainingPrograms.mockReturnValue(queryResult([] as TrainingProgramDto[]))
    const user = userEvent.setup()
    renderPage()
    expect(screen.getByText('Не открыт фармацевтам')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Открыть фармацевтам' }))
    expect(screen.getByLabelText('Название')).toHaveValue(course.title)
    await user.click(screen.getByRole('button', { name: 'Создать программу' }))
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: course.title,
        allowedFormats: ['online'],
        onlineCourseId: course.id,
      }),
      expect.any(Object),
    )
  })

  it('редактирует метаданные программы без лишней версии маршрута', async () => {
    const mutate = vi.fn()
    lmsHooks.useUpdateTrainingProgram.mockReturnValue(mutationResult(mutate))
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Настройки' }))
    expect(screen.getByRole('dialog', { name: 'Редактировать программу' })).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Название'))
    await user.type(screen.getByLabelText('Название'), 'Кардиология 2.0')
    await user.click(screen.getByRole('button', { name: 'Сохранить изменения' }))
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: program.id,
        patch: expect.not.objectContaining({
          stages: expect.anything(),
          allowedFormats: expect.anything(),
        }),
      }),
      expect.any(Object),
    )
    expect(mutate.mock.calls[0][0].patch.name).toBe('Кардиология 2.0')
  })

  it('загружает обложку программы и сохраняет возвращённую сервером ссылку', async () => {
    const upload = vi.fn(
      (_file: File, callbacks: { onSuccess: (value: { coverUrl: string }) => void }) => {
        callbacks.onSuccess({ coverUrl: 'https://epharm.inkar.kz/media/course-cover.png' })
      },
    )
    const update = vi.fn()
    lmsHooks.useUploadTrainingProgramCover.mockReturnValue(mutationResult(upload))
    lmsHooks.useUpdateTrainingProgram.mockReturnValue(mutationResult(update))
    const user = userEvent.setup()
    renderPage()

    await user.click(screen.getByRole('button', { name: 'Настройки' }))
    const dialog = screen.getByRole('dialog', { name: 'Редактировать программу' })
    const file = new File(['png'], 'cover.png', { type: 'image/png' })
    await user.upload(within(dialog).getByLabelText('Выбрать фотографию'), file)
    expect(upload).toHaveBeenCalledWith(
      file,
      expect.objectContaining({
        onSuccess: expect.any(Function),
        onError: expect.any(Function),
      }),
    )
    expect(within(dialog).getByAltText('Обложка программы')).toHaveAttribute(
      'src',
      'https://epharm.inkar.kz/media/course-cover.png',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить изменения' }))
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        patch: expect.objectContaining({
          coverUrl: 'https://epharm.inkar.kz/media/course-cover.png',
          clearCoverUrl: false,
        }),
      }),
      expect.any(Object),
    )
  })

  it('создаёт новую версию при изменении маршрута программы', async () => {
    const mutate = vi.fn()
    lmsHooks.useUpdateTrainingProgram.mockReturnValue(mutationResult(mutate))
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Настройки' }))
    await user.selectOptions(screen.getByLabelText('Онлайн-курс'), '__none__')
    await user.selectOptions(screen.getByLabelText('Тип этапа 1'), 'material')
    await user.click(screen.getByRole('button', { name: 'Сохранить изменения' }))
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: program.id,
        patch: expect.objectContaining({
          stages: expect.any(Array),
          allowedFormats: program.allowedFormats,
          clearOnlineCourseId: true,
        }),
      }),
      expect.any(Object),
    )
  })

  it('«Назначить» на карточке курса открывает назначение этого курса', async () => {
    const mutate = vi.fn()
    lmsHooks.useCreateTrainingAssignments.mockReturnValue(mutationResult(mutate))
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByRole('button', { name: 'Назначить' }))
    expect(screen.getByLabelText('Программа')).toHaveValue(program.id)
    await user.click(screen.getByRole('checkbox', { name: /Айжан Садыкова/ }))
    await user.click(screen.getByRole('button', { name: 'Назначить (1)' }))
    expect(mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        programId: program.id,
        pharmacistIds: [pharmacist.id],
        format: 'online',
        required: true,
        duplicatePolicy: 'skip',
      }),
      expect.any(Object),
    )
  })

})

describe('Курс: «Как видит фармацевт» и список уроков', () => {
  const asReadOnlyRole = () => {
    useUiStore.setState({ authedUser: USERS.bauyrzhan })
    lmsHooks.useTrainingDashboard.mockReturnValue(
      queryResult({
        ...dashboard,
        capabilities: { ...dashboard.capabilities, canManagePrograms: false },
      }),
    )
  }
  const openCourse = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
  }
  const tab = (name: string) => screen.getByRole('button', { name })
  /** The cabinet inside the phone frame, once the lazy preview has loaded and drawn the screen. */
  const phone = async () => {
    const frame = (await screen.findByTitle(
      /Предпросмотр курса/,
      {},
      { timeout: 8000 },
    )) as HTMLIFrameElement
    await waitFor(
      () =>
        expect(
          frame.contentDocument?.getElementById('phone-root')?.childElementCount,
        ).toBeGreaterThan(0),
      { timeout: 8000 },
    )
    return within(frame.contentDocument!.body)
  }

  it('редактор начинает со списка уроков и настроек, вкладка «Как видит фармацевт» рядом', async () => {
    const user = userEvent.setup()
    renderPage()
    await openCourse(user)
    expect(tab('Уроки и настройки')).toHaveClass('active')
    expect(tab('Как видит фармацевт')).not.toHaveClass('active')
    expect(screen.getByRole('button', { name: 'Сохранить курс' })).toBeInTheDocument()
    expect(screen.queryByTestId('phone-frame')).not.toBeInTheDocument()
  })

  it('вкладка «Как видит фармацевт» показывает курс на экране телефона, а «Сохранить курс» там не нужна', async () => {
    const user = userEvent.setup()
    renderPage()
    await openCourse(user)
    await user.click(tab('Как видит фармацевт'))
    const inside = await phone()
    expect(tab('Как видит фармацевт')).toHaveClass('active')
    expect(inside.getByRole('button', { name: 'Начать курс' })).toBeInTheDocument()
    expect(inside.getByText(/Введение/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Сохранить курс' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить урок' })).not.toBeInTheDocument()
    // And back: the list and the save button return.
    await user.click(tab('Уроки и настройки'))
    expect(screen.getByRole('button', { name: 'Сохранить курс' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Добавить урок' })).toBeInTheDocument()
  }, 20_000)

  it('урок в предпросмотре: видео рисуется только в рамке телефона и без запретов перемотки', async () => {
    const user = userEvent.setup()
    renderPage()
    await openCourse(user)
    await user.click(tab('Как видит фармацевт'))
    const inside = await phone()
    expect(document.querySelector('video')).toBeNull()
    await user.click(inside.getByRole('button', { name: 'Начать курс' }))
    await waitFor(() => expect(inside.getByText('Урок 1 из 1')).toBeInTheDocument())
    const frame = screen.getByTitle(/Предпросмотр курса/) as HTMLIFrameElement
    const videos = frame.contentDocument!.querySelectorAll('video')
    expect(videos).toHaveLength(1)
    expect(videos[0]).toHaveAttribute('src', 'https://epharm.inkar.kz/s3/course.mp4')
    expect(videos[0].getAttribute('controlslist') ?? '').not.toContain('noplaybackrate')
    expect(document.querySelector('video')).toBeNull()
  }, 20_000)

  it('роль только на чтение начинает с вида фармацевта: телефон, без списка и кнопок правки', async () => {
    asReadOnlyRole()
    const user = userEvent.setup()
    renderPage()
    await openCourse(user)
    expect(screen.getByTestId('course-editor')).toBeInTheDocument()
    expect(tab('Как видит фармацевт')).toHaveClass('active')
    const inside = await phone()
    expect(inside.getByRole('button', { name: 'Начать курс' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить урок' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Сохранить курс' })).not.toBeInTheDocument()
    expect(screen.getByText('Просмотр содержания курса')).toBeInTheDocument()
  }, 20_000)

  it('роль только на чтение видит и список: названия, что в уроках, без кнопок правки', async () => {
    asReadOnlyRole()
    const user = userEvent.setup()
    renderPage()
    await openCourse(user)
    await user.click(tab('Сведения и уроки'))
    expect(screen.getByText(/1\. Введение/)).toBeInTheDocument()
    expect(screen.getByText('Видео загружено')).toBeInTheDocument()
    expect(screen.getByText('1 вложений')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Редактировать урок/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Добавить урок' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('phone-frame')).not.toBeInTheDocument()
  })

  it('кто может загружать материалы, начинает со списка уроков', async () => {
    exportCaps.data = {
      managed: true,
      trainingActions: { 'courses.view': true, 'courses.upload': true, 'courses.publish': true },
    }
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    expect(tab('Уроки и настройки')).toHaveClass('active')
    expect(screen.getByRole('button', { name: /1\. Введение/ })).toBeInTheDocument()
  })

  it('архивный курс нельзя править, поэтому и редактор начинает с вида фармацевта', async () => {
    lmsHooks.useCourse.mockReturnValue(queryResult({ ...course, status: 'archived' }))
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    expect(tab('Как видит фармацевт')).toHaveClass('active')
    await phone()
  }, 20_000)

  it('урок без видео, текста и вопросов не показывает строку «что внутри»', async () => {
    lmsHooks.useCourse.mockReturnValue(
      queryResult({
        ...course,
        lessonItems: [{ ...course.lessonItems[0], videoUrl: null, content: '', attachments: [] }],
      }),
    )
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    expect(screen.getByText(/1\. Введение/)).toBeInTheDocument()
    expect(screen.queryByText('Видео загружено')).not.toBeInTheDocument()
    expect(screen.queryByText(/Текст:/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Вопросов:/)).not.toBeInTheDocument()
  })

  it('в списке видно число вопросов урока', async () => {
    lmsHooks.useCourse.mockReturnValue(
      queryResult({
        ...course,
        lessonItems: [
          {
            ...course.lessonItems[0],
            videoUrl: null,
            quizQuestions: [
              { id: 'q1', prompt: 'А?', options: ['1', '2'], correctOption: 0, explanation: '' },
              { id: 'q2', prompt: 'Б?', options: ['1', '2'], correctOption: 1, explanation: '' },
            ],
          },
        ],
      }),
    )
    const user = userEvent.setup()
    renderPage('/lms?tab=courses')
    await user.click(screen.getByRole('button', { name: 'Основы категории' }))
    expect(screen.getByText('Вопросов: 2')).toBeInTheDocument()
  })
})
