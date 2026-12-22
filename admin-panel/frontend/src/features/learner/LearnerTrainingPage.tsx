import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import jsQR from 'jsqr'
import LearnerMerchTask from '@/features/merch/LearnerMerchTask'
import MonthlyVisitPanel from '@/features/merch/MonthlyVisitPanel'
import {
  AlertCircle,
  Award,
  ArrowLeft,
  BookOpen,
  Building2,
  Camera,
  CameraOff,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Coins,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Gift,
  GraduationCap,
  Headphones,
  Home,
  IdCard,
  Languages,
  Lock,
  LogOut,
  Loader2,
  MapPin,
  MessageCircle,
  PackageSearch,
  Phone,
  Pill,
  PlayCircle,
  QrCode,
  ReceiptText,
  Radio,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import { proxyMedia } from '../../lib/media'
import { useUiStore, type Lang } from '@/app/store'
import { currentLearnerTranslate, learnerTranslate, useLearnerT } from './learner-i18n'
import type { CourseLiveRoomDto } from '@/lib/api-types'
import { parseLoginIdentifier } from './login-identifier'
import { LoginIdField, PasswordField } from './LearnerLoginFields'
import { useSmartHeader } from './useSmartHeader'
import { GuardedVideo, type GuardedVideoProgress } from './GuardedVideo'
import { EarnSection } from './earn/EarnSection'
import { PreLaunchNote } from './PreLaunchNote'
import { InstallAppCard } from './InstallAppCard'
import { useLearnerPwa } from './pwa'
import { videoProgressToSave } from './guardedVideoRules'
import { CoursePath } from './course/CoursePath'
import { FinalTest } from './course/FinalTest'
import { LessonBlock, LessonReader } from './course/LessonReader'
import { ImageViewer } from './course/ImageViewer'
import { lessonGroups, lessonGroupsDone, lessonCountKey } from './course/lessonGroups'
import { documentOf, scrollToTopOf } from './course/frameWindow'
import { lessonMinutes, lessonSections } from './course/lessonContent'
import { SelfCheck, type SelfCheckQuestion } from './course/SelfCheck'
import IdentityNameClaim from './IdentityNameClaim'
import { MonthBonus } from './MonthBonus'
import { compareCourses, daysToDeadline } from './courseOrder'
import { trackCabinet, watchCabinet } from './usage'
import { Garland, LessonGarland } from '../season/Garland'
import { NewYearHero } from '../season/NewYearHero'
import { Snow } from '../season/Snow'
import { WinterScene } from '../season/WinterScene'
import { newYearSeason } from '../season/newYear'

type Tokens = {
  accessToken: string
  refreshToken: string
}

type TokenLifecycle = {
  isCurrent: () => boolean
  onRefreshed: (tokens: Tokens) => void
  onExpired: () => void
}

type Pharmacist = {
  id: string
  name: string
  phone: string
  /** The pharmacist's own IIN, shown on their profile (26.11.2026). */
  iin?: string | null
  pharmacyName: string | null
  status?: string
  city: string
  tier?: string
  balance?: number
  earned30d?: number
  /** The language kept on the card (26.11.2026): `ru`, `kk`, or null when never chosen. */
  language?: string | null
  /** A course reviewer's test card (29.11.2026): videos wind forward, texts do not wait. */
  courseReviewer?: boolean
}

type PersonalBalance = {
  balanceKzt: number
  currency: 'KZT'
  /** ePharm is not officially launched yet: the cabinet explains the balance (03.12.2026). */
  preLaunch?: boolean
}

type RecommendationProduct = {
  id: string
  name: string
  brand: string
  mnn: string
  volume: string
  barcodes: string[]
  ipartId: string | null
  catalogPriceKzt: number
  catalogUpdatedAt: string
}

type RecommendationCampaign = {
  id: string
  title: string
  dateStart: string | null
  dateEnd: string | null
}

type RecommendationTrigger = {
  kind: 'product' | 'acc_group' | 'acc_subgroup' | 'acc_mnn' | 'product_any' | 'mnn'
  value: string | string[]
  label?: string
  exclude?: string[]
  conditions?: {
    kind: 'acc_group' | 'acc_subgroup' | 'acc_mnn'
    value: string
    label?: string | null
  }[]
}

type RecommendationOffer = {
  ruleId: string
  product: RecommendationProduct
  bonusKzt: number
  script: string
  advantages: string[]
}

type PersonalRecommendation = {
  campaign: RecommendationCampaign | null
  type: 'substitution' | 'crosssell'
  trigger: RecommendationTrigger
  triggerProducts: RecommendationProduct[]
  offers: RecommendationOffer[]
}

type TopProductOffer = {
  ruleId: string
  type: 'substitution' | 'crosssell'
  product: RecommendationProduct
  script: string
}

type TopProduct = {
  productId: string
  name: string
  receipts: number
  offers: TopProductOffer[]
}

type TopProductsPage = { items: TopProduct[]; days: number }

type PersonalRecommendationsPage = {
  items: PersonalRecommendation[]
  page: number
  size: number
  total: number
  currency: 'KZT'
}

type TrainingEvent = {
  id: string
  title: string
  startsAt?: string | null
  endsAt?: string | null
  timezone?: string
  city: string
  address: string
  mapUrl?: string | null
  capacity: number
  occupied: number
  status: string
}

type Certificate = {
  id: string
  number: string
  assignmentId: string
  programName: string
  format: string
  issuedAt?: string | null
  expiresAt?: string | null
  score?: number | null
  status: string
  pdfUrl?: string | null
}

type TrainingNotification = {
  id: string
  eventType: string
  title: string
  message: string
  assignmentId?: string | null
  eventId?: string | null
  read: boolean
  scheduledAt?: string | null
  readAt?: string | null
}

type TrainingReward = {
  id: string
  amount: number
  reason: string
  status: string
  issuedAt?: string | null
}

type PromotionTier = {
  minQty: number
  price: number
  bonus: number
}

type Promotion = {
  id: string
  title?: string | null
  productId: string
  name: string
  brand?: string | null
  mnn?: string | null
  rxOtc?: string | null
  imageUrl?: string | null
  overrideDescription?: string | null
  barcode?: string | null
  category?: string | null
  categories?: string[]
  dateStart?: string | null
  dateEnd?: string | null
  tiers: PromotionTier[]
}

type CatalogProduct = {
  id: string
  name: string
  brand?: string | null
  mnn?: string | null
  rxOtc?: string | null
  price?: number | null
  priceMin?: number | null
  priceMax?: number | null
  pharmacyPriceCount?: number | null
  currency?: string
  imageUrl?: string | null
  barcode?: string | null
  category?: string | null
  categories?: string[]
}

type CatalogPage = {
  items: CatalogProduct[]
  total: number
  limit: number
  offset: number
}

type CatalogDetail = CatalogProduct & {
  atc?: string | null
  images?: string[]
  country?: string | null
  manufacturer?: string | null
  description?: string | null
  keyFacts?: string[]
  marketplaceLinks?: Array<{ platform: string; url?: string | null; price?: number | null }>
  qa?: Array<{ q: string; a: string }>
  hasActiveCampaign?: boolean
  promoId?: string | null
  campaignTitle?: string | null
  bonus?: number | null
}

type MobileReceipt = {
  id: string
  status: 'inReview' | 'confirmed' | 'rejected' | string
  productName: string
  sku: string
  amount: number
  bonus?: number | null
  bonusCredited: number
  photoUrl?: string | null
  rejectedReason?: string | null
  pharmacyName: string
  createdAt: string
}

type PortalSection = 'home' | 'earn' | 'training' | 'recommendations' | 'certificates' | 'profile'

type Lesson = {
  id: string
  title: string
  description?: string
  content?: string
  kind?: string
  videoUrl?: string | null
  externalUrl?: string | null
  liveProvider?: string | null
  liveStatus?: 'scheduled' | 'live' | 'ended' | null
  liveStartAt?: string | null
  liveEndAt?: string | null
  liveChatEnabled?: boolean
  liveQaEnabled?: boolean
  liveReactionsEnabled?: boolean
  required?: boolean
  minimumWatchPct?: number | null
  quizQuestions?: Array<{
    id: string
    prompt: string
    options: string[]
    /** Present only for self-check questions of text and video lessons; graded tests never send it. */
    correctOption?: number | null
    explanation?: string
    lessonId?: string
  }>
  quizPassingScore?: number
  quizDrawCount?: number | null
  quizScore?: number | null
  quizAttempts?: number
  durationMin?: number
  order?: number
  progressPct?: number | null
  lastPositionSeconds?: number | null
  completedAt?: string | null
  attachments?: Array<{
    id: string
    title: string
    fileName: string
    contentType: string
    mediaUrl: string
    sizeBytes: number
    kind: 'image' | 'video' | 'audio' | 'document'
  }>
}

type Course = {
  id: string
  title: string
  description?: string
  coverUrl?: string | null
  durationMin?: number
  totalDurationMin?: number
  lessons: Lesson[]
  /** The course's own file to download from the top of its page (the producer's deck), V130. */
  handoutUrl?: string | null
  handoutTitle?: string | null
}

type Stage = {
  id: string
  title: string
  type: string
  status: string
  progressPct: number
  contentUrl?: string | null
  course?: Course | null
}

type Assignment = {
  id: string
  programId?: string
  programVersion?: number
  programName: string
  programShortDescription?: string
  coverUrl?: string | null
  pharmacyName: string
  city: string
  status: string
  format: string
  priority?: string
  required?: boolean
  event?: TrainingEvent | null
  startsAt?: string | null
  dueAt?: string | null
  progressPct: number
  score?: number | null
  startedAt?: string | null
  completedAt?: string | null
  stages: Stage[]
  certificate?: Certificate | null
  reward?: TrainingReward | null
  /** False for an introduction course (INK-444): no certificate is issued or promised. */
  issuesCertificate?: boolean
}

type QuizSubmissionResult = {
  score: number
  passed: boolean
  correctAnswers: number
  totalQuestions: number
  attempt: number
  assignment: Assignment
  weakLessonIds?: string[]
}

type Overview = {
  total: number
  inProgress: number
  completed: number
  overdue: number
  upcomingEvents?: TrainingEvent[]
  assignments: Assignment[]
  certificates?: Certificate[]
  notifications?: TrainingNotification[]
  defaultFormat?: string | null
  cityRanking?: {
    city: string
    position: number
    total: number
    score: number
  }
}

// The admin course preview draws the real lesson screen from these same shapes.
export type { Tokens, TokenLifecycle, Lesson, Stage, Assignment, QuizSubmissionResult }

const TOKEN_KEY = 'epharm.learner.tokens'
/** The page-level error banner: a refused lesson save scrolls it into view, the button that caused it is far below. */
const PAGE_ERROR_ID = 'learner-page-error'

function lessonThreshold(lesson: Lesson) {
  return lesson.kind === 'video' || !!lesson.videoUrl
    ? Math.min(100, Math.max(1, lesson.minimumWatchPct ?? 80))
    : 100
}

function lessonCompleted(lesson: Lesson) {
  return !!lesson.completedAt || (lesson.progressPct ?? 0) >= lessonThreshold(lesson)
}

function readTokens(): Tokens | null {
  try {
    const persisted = localStorage.getItem(TOKEN_KEY)
    const legacySession = persisted ? null : sessionStorage.getItem(TOKEN_KEY)
    const raw = persisted ?? legacySession
    if (legacySession) {
      localStorage.setItem(TOKEN_KEY, legacySession)
      sessionStorage.removeItem(TOKEN_KEY)
    }
    return raw ? (JSON.parse(raw) as Tokens) : null
  } catch {
    return null
  }
}

function storeTokens(tokens: Tokens) {
  const serialized = JSON.stringify(tokens)
  try {
    localStorage.setItem(TOKEN_KEY, serialized)
    sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Private/locked-down browsers may block localStorage. Keep the current tab usable.
    sessionStorage.setItem(TOKEN_KEY, serialized)
  }
}

function removeTokens() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } finally {
    sessionStorage.removeItem(TOKEN_KEY)
  }
}

/** A language picked in the cabinet that the card does not know yet: picked while signed out, or the save failed. */
const LANG_UNSAVED_KEY = 'epharm.learner.langUnsaved'

function markLanguageUnsaved(unsaved: boolean) {
  try {
    if (unsaved) localStorage.setItem(LANG_UNSAVED_KEY, '1')
    else localStorage.removeItem(LANG_UNSAVED_KEY)
  } catch {
    // A blocked storage only loses the reminder: the next pick saves the language again.
  }
}

function languageUnsaved() {
  try {
    return localStorage.getItem(LANG_UNSAVED_KEY) === '1'
  } catch {
    return false
  }
}

/** The card keeps the cabinet language (owner, 26.11.2026): the till shows notices from HQ in it. */
async function saveCardLanguage(language: Lang, tokens: Tokens, lifecycle: TokenLifecycle) {
  markLanguageUnsaved(true)
  await request<{ language: string | null }>(
    '/api/mobile/me/language',
    { method: 'PUT', body: JSON.stringify({ language }), cache: 'no-store', credentials: 'omit' },
    tokens,
    lifecycle,
  )
  markLanguageUnsaved(false)
}

/**
 * After sign-in: a language picked here that the card does not know yet goes to the card; otherwise the card's
 * language (picked on another device) applies here. Never chosen anywhere: Kazakh already used here goes to the card.
 */
function syncCardLanguage(
  card: string | null | undefined,
  tokens: Tokens,
  lifecycle: TokenLifecycle,
) {
  const { language, setLanguage } = useUiStore.getState()
  const saved = card === 'ru' || card === 'kk' ? card : null
  if (languageUnsaved() || (saved === null && language === 'kk')) {
    if (saved === language) markLanguageUnsaved(false)
    else void saveCardLanguage(language, tokens, lifecycle).catch(() => undefined)
    return
  }
  if (saved && saved !== language) setLanguage(saved)
}

function messageFrom(error: unknown) {
  if (error instanceof Error) return error.message
  return currentLearnerTranslate('Не удалось выполнить запрос')
}

class LearnerApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(message: string, status: number, code: string | null = null) {
    super(message)
    this.name = 'LearnerApiError'
    this.status = status
    this.code = code
  }
}

const refreshInFlight = new Map<string, Promise<Tokens>>()

function requireCurrentSession(lifecycle?: TokenLifecycle) {
  if (lifecycle && !lifecycle.isCurrent())
    throw new DOMException('Learner session changed', 'AbortError')
}

async function decodeSessionResponse<T>(
  response: Response,
  lifecycle?: TokenLifecycle,
): Promise<T> {
  requireCurrentSession(lifecycle)
  const result = await decodeResponse<T>(response)
  requireCurrentSession(lifecycle)
  return result
}

async function fetchResponse(path: string, init: RequestInit, tokens?: Tokens | null) {
  return fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(tokens?.accessToken ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
      ...init.headers,
    },
  })
}

async function decodeResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string
      code?: string
    } | null
    throw new LearnerApiError(
      body?.message ||
        currentLearnerTranslate('Сервер вернул ошибку {status}', { status: response.status }),
      response.status,
      body?.code ?? null,
    )
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

async function refreshTokens(refreshToken: string): Promise<Tokens> {
  let pending = refreshInFlight.get(refreshToken)
  if (!pending) {
    pending = (async () => {
      const response = await fetchResponse('/api/mobile/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      })
      const result = await decodeResponse<{ tokens: Tokens }>(response)
      return result.tokens
    })().finally(() => {
      refreshInFlight.delete(refreshToken)
    })
    refreshInFlight.set(refreshToken, pending)
  }
  return pending
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  tokens?: Tokens | null,
  lifecycle?: TokenLifecycle,
): Promise<T> {
  requireCurrentSession(lifecycle)
  let response = await fetchResponse(path, init, tokens)
  requireCurrentSession(lifecycle)
  if (response.status === 401 && tokens?.refreshToken && lifecycle) {
    try {
      const refreshed = await refreshTokens(tokens.refreshToken)
      requireCurrentSession(lifecycle)
      lifecycle.onRefreshed(refreshed)
      response = await fetchResponse(path, init, refreshed)
    } catch (error) {
      if (error instanceof LearnerApiError && error.status === 401) lifecycle.onExpired()
      throw error
    }
  }
  if (response.status === 401 && lifecycle) lifecycle.onExpired()
  return decodeSessionResponse<T>(response, lifecycle)
}

async function requestPersonalData<T>(
  path: string,
  tokens: Tokens,
  lifecycle: TokenLifecycle,
): Promise<T> {
  requireCurrentSession(lifecycle)
  const init: RequestInit = {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  }
  let response = await fetchResponse(path, init, tokens)
  requireCurrentSession(lifecycle)
  if (response.status === 401 && tokens.refreshToken) {
    try {
      const refreshed = await refreshTokens(tokens.refreshToken)
      requireCurrentSession(lifecycle)
      lifecycle.onRefreshed(refreshed)
      response = await fetchResponse(path, init, refreshed)
    } catch (error) {
      if (error instanceof LearnerApiError && error.status === 401) lifecycle.onExpired()
      throw error
    }
  }
  // Surface a personal-data authorization failure without substituting profile data.
  return decodeSessionResponse<T>(response, lifecycle)
}

function personalDataError(error: unknown, subject: 'balance' | 'recommendations') {
  const unavailable =
    subject === 'balance'
      ? currentLearnerTranslate('Баланс временно недоступен')
      : currentLearnerTranslate('Рекомендации временно недоступны')
  if (!(error instanceof LearnerApiError)) return unavailable
  if (error.code === 'USER_NOT_FOUND')
    return currentLearnerTranslate('Аккаунт ePharm не найден. Войдите заново.')
  if (error.code === 'USER_NOT_ACTIVE')
    return currentLearnerTranslate('Аккаунт ePharm не активен. Обратитесь к администратору.')
  if (error.code === 'FORBIDDEN')
    return currentLearnerTranslate('Для просмотра нужен личный аккаунт фармацевта ePharm.')
  if (error.status === 401 || error.code === 'UNAUTHORIZED') {
    return currentLearnerTranslate('Подтвердите личный вход ePharm, чтобы загрузить данные.')
  }
  if (error.status === 400 || error.code === 'VALIDATION_FAILED') {
    return currentLearnerTranslate('Не удалось загрузить данные: неверные параметры запроса.')
  }
  return unavailable
}

async function requestForm<T>(
  path: string,
  body: FormData,
  tokens: Tokens,
  lifecycle: TokenLifecycle,
): Promise<T> {
  requireCurrentSession(lifecycle)
  const send = (activeTokens: Tokens) =>
    fetch(path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeTokens.accessToken}` },
      body,
    })
  let response = await send(tokens)
  requireCurrentSession(lifecycle)
  if (response.status === 401 && tokens.refreshToken) {
    try {
      const refreshed = await refreshTokens(tokens.refreshToken)
      requireCurrentSession(lifecycle)
      lifecycle.onRefreshed(refreshed)
      response = await send(refreshed)
    } catch (error) {
      if (error instanceof LearnerApiError && error.status === 401) lifecycle.onExpired()
      throw error
    }
  }
  if (response.status === 401) lifecycle.onExpired()
  return decodeSessionResponse<T>(response, lifecycle)
}

async function requestTaskPhoto(
  path: string,
  tokens: Tokens,
  lifecycle: TokenLifecycle,
  signal: AbortSignal,
): Promise<Blob> {
  requireCurrentSession(lifecycle)
  const init: RequestInit = {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    headers: { Accept: 'image/jpeg,image/png' },
  }
  let response = await fetchResponse(path, init, tokens)
  requireCurrentSession(lifecycle)
  if (response.status === 401 && tokens.refreshToken) {
    try {
      const refreshed = await refreshTokens(tokens.refreshToken)
      requireCurrentSession(lifecycle)
      lifecycle.onRefreshed(refreshed)
      response = await fetchResponse(path, init, refreshed)
    } catch (failure) {
      if (failure instanceof LearnerApiError && failure.status === 401) lifecycle.onExpired()
      throw failure
    }
  }
  if (response.status === 401) lifecycle.onExpired()
  requireCurrentSession(lifecycle)
  if (!response.ok) return decodeSessionResponse<never>(response, lifecycle)
  const blob = await response.blob()
  requireCurrentSession(lifecycle)
  if (!['image/jpeg', 'image/png'].includes(blob.type))
    throw new Error('Предпросмотр этого формата недоступен.')
  return blob
}

const statusLabel: Record<string, string> = {
  planned: 'Запланировано',
  scheduled: 'Запланировано',
  not_started: 'Не начато',
  in_progress: 'В процессе',
  waiting_online: 'Онлайн-этап',
  waiting_test: 'Ожидает тест',
  waiting_exam: 'Ожидает экзамен',
  waiting_event_selection: 'Выберите мероприятие',
  waiting_offline: 'Ожидает очный этап',
  waiting_attendance: 'Ожидает посещение',
  waiting_review: 'На проверке',
  retake_required: 'Нужна пересдача',
  completed: 'Завершено',
  overdue: 'Просрочено',
  paused: 'Приостановлено',
  cancelled: 'Отменено',
  available: 'Доступно',
  locked: 'Заблокировано',
  failed: 'Не пройдено',
  skipped: 'Пропущено',
}

function statusText(value: string) {
  return currentLearnerTranslate(statusLabel[value] || value)
}

function formatDate(value?: string | null) {
  if (!value) return currentLearnerTranslate('Без срока')
  const date = new Date(value)
  if (useUiStore.getState().language === 'kk') {
    const months = [
      'қаңтар',
      'ақпан',
      'наурыз',
      'сәуір',
      'мамыр',
      'маусым',
      'шілде',
      'тамыз',
      'қыркүйек',
      'қазан',
      'қараша',
      'желтоқсан',
    ]
    return `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()} ж.`
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function formatDateTime(value?: string | null) {
  if (!value) return currentLearnerTranslate('Дата уточняется')
  const date = new Date(value)
  if (useUiStore.getState().language === 'kk') {
    const dateOnly = formatDate(value).replace(/ ж\.$/, '')
    const time = new Intl.DateTimeFormat('kk-KZ', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date)
    return `${dateOnly}, ${time}`
  }
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function formatKzt(value?: number | null) {
  return `${new Intl.NumberFormat('ru-RU').format(value ?? 0)} ₸`
}

function promotionPeriod(promotion: Promotion) {
  if (!promotion.dateStart && !promotion.dateEnd)
    return currentLearnerTranslate('Постоянное предложение')
  if (promotion.dateStart && promotion.dateEnd) {
    return `${formatDate(promotion.dateStart)} — ${formatDate(promotion.dateEnd)}`
  }
  return promotion.dateStart
    ? currentLearnerTranslate('С {date}', { date: formatDate(promotion.dateStart) })
    : currentLearnerTranslate('До {date}', { date: formatDate(promotion.dateEnd) })
}

function extractQrToken(value: string) {
  const match = value
    .trim()
    .match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i)
  return match?.[0] ?? ''
}

function extractCheckInCode(value: string) {
  const digits = value.replace(/\D/g, '')
  return digits.length === 6 ? digits : ''
}

export default function LearnerTrainingPage() {
  const t = useLearnerT()
  const language = useUiStore((state) => state.language)
  const navigate = useNavigate()
  const location = useLocation()
  const { assignmentId, lessonId, taskId } = useParams<{
    assignmentId?: string
    lessonId?: string
    taskId?: string
  }>()
  const portalSection: PortalSection = location.pathname.startsWith('/learn/catalog')
    ? 'home'
    : location.pathname.startsWith('/learn/training')
      ? 'training'
      : location.pathname.startsWith('/learn/recommendations')
        ? 'recommendations'
        : location.pathname.startsWith('/learn/earn')
          ? 'earn'
          : location.pathname.startsWith('/learn/certificates')
            ? 'certificates'
            : location.pathname.startsWith('/learn/profile')
              ? 'profile'
              : 'home'
  const [tokens, setTokens] = useState<Tokens | null>(() => readTokens())
  const monthlyVisit = location.pathname === '/learn/merch/visits'
  const [sessionEpoch, setSessionEpoch] = useState(0)
  const sessionVersion = useRef(0)
  const mounted = useRef(true)
  const portalRequest = useRef(0)
  const [pharmacist, setPharmacist] = useState<Pharmacist | null>(null)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [portalLoadedAt, setPortalLoadedAt] = useState(0)
  const [personalBalance, setPersonalBalance] = useState<PersonalBalance | null>(null)
  const [personalRecommendations, setPersonalRecommendations] =
    useState<PersonalRecommendationsPage | null>(null)
  const [personalDataLoading, setPersonalDataLoading] = useState(Boolean(tokens))
  const [balanceError, setBalanceError] = useState('')
  const [recommendationsError, setRecommendationsError] = useState('')
  const [selected, setSelected] = useState<Assignment | null>(null)
  // «ИИН или номер телефона» as typed. No SMS activation or reset here since 25.11.2026: the password is set
  // at the till (ePharm icon by the clock, block «Заполните профиль» at the bottom).
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const authenticationVersion = useRef(0)
  const authenticationRequest = useRef<AbortController | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const smartHeader = useSmartHeader()
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(Boolean(tokens))
  const [error, setError] = useState('')
  // The reason the server gave for the last refused lesson save: gone as soon as a later save is accepted.
  const progressError = useRef('')
  const [availableEvents, setAvailableEvents] = useState<TrainingEvent[]>([])
  const [eventsLoading, setEventsLoading] = useState(false)
  const [attendanceOpen, setAttendanceOpen] = useState(false)

  const cancelAuthentication = useCallback(() => {
    authenticationVersion.current += 1
    authenticationRequest.current?.abort()
    authenticationRequest.current = null
    setPassword('')
    setBusy(false)
  }, [])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      authenticationVersion.current += 1
      authenticationRequest.current?.abort()
    }
  }, [])

  const clearSession = useCallback(() => {
    cancelAuthentication()
    sessionVersion.current += 1
    setSessionEpoch(sessionVersion.current)
    removeTokens()
    setTokens(null)
    setPharmacist(null)
    setOverview(null)
    setPersonalBalance(null)
    setPersonalRecommendations(null)
    setPersonalDataLoading(false)
    setBalanceError('')
    setRecommendationsError('')
    setSelected(null)
    setAvailableEvents([])
  }, [cancelAuthentication])

  const persistTokens = useCallback(
    (nextTokens: Tokens) => {
      cancelAuthentication()
      sessionVersion.current += 1
      setSessionEpoch(sessionVersion.current)
      storeTokens(nextTokens)
      setTokens(nextTokens)
    },
    [cancelAuthentication],
  )

  const tokenLifecycle = useMemo<TokenLifecycle>(
    () => ({
      isCurrent: () => mounted.current && sessionVersion.current === sessionEpoch,
      onRefreshed: (nextTokens) => {
        if (!mounted.current || sessionVersion.current !== sessionEpoch) return
        storeTokens(nextTokens)
        setTokens(nextTokens)
      },
      onExpired: () => {
        if (mounted.current && sessionVersion.current === sessionEpoch) clearSession()
      },
    }),
    [clearSession, sessionEpoch],
  )

  const merchRequest = useCallback(
    <T,>(path: string, init: RequestInit = {}) =>
      request<T>(path, { ...init, cache: 'no-store', credentials: 'omit' }, tokens, tokenLifecycle),
    [tokens, tokenLifecycle],
  )
  // «Бонусы» (26.11.2026): the tab loads its own data with the pharmacist's session.
  const earnFetch = useCallback(
    <T,>(path: string) => requestPersonalData<T>(path, tokens!, tokenLifecycle),
    [tokens, tokenLifecycle],
  )
  // The language switch also keeps the choice on the card, so the till speaks it too (26.11.2026).
  const pickLanguage = useCallback(
    (next: Lang) => {
      if (!tokens) {
        markLanguageUnsaved(true)
        return
      }
      void saveCardLanguage(next, tokens, tokenLifecycle).catch(() => undefined)
    },
    [tokens, tokenLifecycle],
  )
  const merchForm = useCallback(
    <T,>(path: string, body: FormData) => {
      if (!tokens) return Promise.reject(new Error('Войдите в личный кабинет.'))
      return requestForm<T>(path, body, tokens, tokenLifecycle)
    },
    [tokens, tokenLifecycle],
  )
  const merchPhoto = useCallback(
    (path: string, signal: AbortSignal) => {
      if (!tokens) return Promise.reject(new Error('Войдите в личный кабинет.'))
      return requestTaskPhoto(path, tokens, tokenLifecycle, signal)
    },
    [tokens, tokenLifecycle],
  )

  // Before the first paint: added after it, the admin colours showed for a moment and the button and field
  // colours then animated to the cabinet ones (17.12.2026).
  useLayoutEffect(() => {
    const previousTitle = document.title
    document.title = `ePharm — ${learnerTranslate(language, 'Обучение')}`
    document.body.classList.add('learner-portal')
    return () => {
      document.title = previousTitle
      document.body.classList.remove('learner-portal')
    }
  }, [language])

  const loadPortal = useCallback(
    async (activeTokens: Tokens) => {
      const epoch = sessionVersion.current
      const requestId = ++portalRequest.current
      const isCurrent = () =>
        mounted.current && sessionVersion.current === epoch && portalRequest.current === requestId
      setPersonalDataLoading(true)
      setPersonalBalance(null)
      setPersonalRecommendations(null)
      setBalanceError('')
      setRecommendationsError('')
      let coreLoaded = false
      try {
        const [me, training] = await Promise.all([
          request<Pharmacist>('/api/mobile/auth/me', {}, activeTokens, tokenLifecycle),
          request<Overview>('/api/mobile/training', {}, activeTokens, tokenLifecycle),
        ])
        if (!isCurrent()) return
        setPharmacist(me)
        syncCardLanguage(me.language, activeTokens, tokenLifecycle)
        setOverview(training)
        setPortalLoadedAt(Date.now())
        coreLoaded = true
      } catch (loadError) {
        if (isCurrent()) setError(messageFrom(loadError))
      } finally {
        if (isCurrent()) setLoading(false)
      }

      if (!isCurrent()) return
      if (!coreLoaded) {
        setPersonalDataLoading(false)
        return
      }

      const personalTokens = readTokens() ?? activeTokens
      const [balanceResult, recommendationsResult] = await Promise.allSettled([
        requestPersonalData<PersonalBalance>(
          '/api/mobile/me/balance',
          personalTokens,
          tokenLifecycle,
        ),
        requestPersonalData<PersonalRecommendationsPage>(
          '/api/mobile/me/recommendations?page=0&size=20',
          personalTokens,
          tokenLifecycle,
        ),
      ])

      if (!isCurrent()) return
      if (balanceResult.status === 'fulfilled') {
        setPersonalBalance(balanceResult.value)
      } else {
        setBalanceError(personalDataError(balanceResult.reason, 'balance'))
      }
      if (recommendationsResult.status === 'fulfilled') {
        setPersonalRecommendations(recommendationsResult.value)
      } else {
        setRecommendationsError(personalDataError(recommendationsResult.reason, 'recommendations'))
      }
      setPersonalDataLoading(false)
    },
    [tokenLifecycle],
  )

  const authenticated = tokens !== null
  useEffect(() => {
    if (!authenticated) return
    const timer = window.setTimeout(() => {
      const activeTokens = readTokens()
      if (activeTokens) void loadPortal(activeTokens)
      else clearSession()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [authenticated, clearSession, loadPortal])

  const activePharmacistId = pharmacist?.id
  const activePharmacistStatus = pharmacist?.status
  useEffect(() => {
    if (
      !authenticated ||
      !activePharmacistId ||
      personalDataLoading ||
      (activePharmacistStatus && activePharmacistStatus !== 'active')
    )
      return
    let cancelled = false
    let busy = false
    const refreshBalance = async () => {
      if (busy || document.visibilityState === 'hidden') return
      const activeTokens = readTokens()
      if (!activeTokens) return
      const epoch = sessionVersion.current
      const requestId = portalRequest.current
      const isCurrent = () =>
        !cancelled && sessionVersion.current === epoch && portalRequest.current === requestId
      busy = true
      try {
        const balance = await requestPersonalData<PersonalBalance>(
          '/api/mobile/me/balance',
          activeTokens,
          tokenLifecycle,
        )
        if (isCurrent()) {
          setPersonalBalance(balance)
          setBalanceError('')
        }
      } catch (loadError) {
        if (isCurrent()) setBalanceError(personalDataError(loadError, 'balance'))
      } finally {
        busy = false
      }
    }
    const timer = window.setInterval(() => void refreshBalance(), 30_000)
    const onVisible = () => void refreshBalance()
    window.addEventListener('focus', onVisible)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', onVisible)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [
    authenticated,
    activePharmacistId,
    activePharmacistStatus,
    personalDataLoading,
    tokenLifecycle,
  ])

  const loadAssignment = useCallback(
    async (id: string, activeTokens: Tokens, signal: AbortSignal) => {
      const epoch = sessionVersion.current
      const isCurrent = () => !signal.aborted && sessionVersion.current === epoch
      setBusy(true)
      setError('')
      setAvailableEvents([])
      try {
        const detail = await request<Assignment>(
          `/api/mobile/training/assignments/${id}`,
          { signal },
          activeTokens,
          tokenLifecycle,
        )
        if (!isCurrent()) return
        setSelected(detail)
        if (detail.format !== 'online' && !detail.event) {
          setEventsLoading(true)
          try {
            const events = await request<TrainingEvent[]>(
              `/api/mobile/training/assignments/${detail.id}/events`,
              { signal },
              activeTokens,
              tokenLifecycle,
            )
            if (isCurrent()) setAvailableEvents(events)
          } finally {
            if (isCurrent()) setEventsLoading(false)
          }
        }
      } catch (loadError) {
        if (isCurrent()) setError(messageFrom(loadError))
      } finally {
        if (isCurrent()) setBusy(false)
      }
    },
    [tokenLifecycle],
  )

  useEffect(() => {
    if (!tokens || !assignmentId) return
    const controller = new AbortController()
    const timer = window.setTimeout(
      () => void loadAssignment(assignmentId, tokens, controller.signal),
      0,
    )
    return () => {
      window.clearTimeout(timer)
      controller.abort()
      setBusy(false)
      setEventsLoading(false)
    }
  }, [assignmentId, loadAssignment, tokens])

  function beginAuthenticationRequest() {
    // Identity changes, navigation and unmount invalidate every authentication
    // response, including transports that finish after cancellation. Never replay a mutation.
    const version = ++authenticationVersion.current
    authenticationRequest.current?.abort()
    const controller = new AbortController()
    authenticationRequest.current = controller
    return {
      signal: controller.signal,
      isCurrent: () => version === authenticationVersion.current && !controller.signal.aborted,
    }
  }

  function changeLoginId(value: string) {
    // A sign-in still in flight belongs to the previous identity: drop it, keep the typed password.
    authenticationVersion.current += 1
    authenticationRequest.current?.abort()
    authenticationRequest.current = null
    setBusy(false)
    setLoginId(value.replace(/[^\d\s()+-]/g, '').slice(0, 24))
  }

  async function login(event: React.FormEvent) {
    event.preventDefault()
    // An IIN goes in the old `{iin, password}` body, so an older server still accepts it.
    const identifier = parseLoginIdentifier(loginId)
    if (!identifier || password.length < 4) return
    const attempt = beginAuthenticationRequest()
    setBusy(true)
    setError('')
    try {
      const result = await request<{
        tokens: Tokens
        pharmacist: Pharmacist
      }>('/api/mobile/auth/login', {
        method: 'POST',
        body: JSON.stringify({ ...identifier, password }),
        signal: attempt.signal,
      })
      if (!attempt.isCurrent()) return
      persistTokens(result.tokens)
      setPharmacist(result.pharmacist)
    } catch (loginError) {
      if (attempt.isCurrent()) setError(messageFrom(loginError))
    } finally {
      if (attempt.isCurrent()) setBusy(false)
    }
  }

  const signedInId = pharmacist?.id
  useEffect(() => {
    if (!signedInId) return
    trackCabinet('open')
    return watchCabinet()
  }, [signedInId])
  useEffect(() => {
    if (!signedInId) return
    if (lessonId) trackCabinet('lesson', lessonId)
    else if (assignmentId) trackCabinet('course', assignmentId)
    else if (!taskId) trackCabinet('section', monthlyVisit ? 'visits' : portalSection)
  }, [signedInId, lessonId, assignmentId, taskId, monthlyVisit, portalSection])

  function openAssignment(assignment: Assignment) {
    navigate(`/learn/course/${assignment.id}`)
  }

  async function refreshPortal() {
    if (!tokens) return
    setLoading(true)
    setError('')
    await loadPortal(tokens)
  }

  async function startAssignment(assignment: Assignment) {
    if (!tokens) return
    setBusy(true)
    setError('')
    try {
      const updated = await request<Assignment>(
        `/api/mobile/training/assignments/${assignment.id}/start`,
        { method: 'POST' },
        tokens,
        tokenLifecycle,
      )
      if (!tokenLifecycle.isCurrent()) return
      setSelected(updated)
      const refreshed = await request<Overview>('/api/mobile/training', {}, tokens, tokenLifecycle)
      if (!tokenLifecycle.isCurrent()) return
      setOverview(refreshed)
    } catch (startError) {
      if (tokenLifecycle.isCurrent()) setError(messageFrom(startError))
    } finally {
      if (tokenLifecycle.isCurrent()) setBusy(false)
    }
  }

  async function selectTrainingEvent(event: TrainingEvent) {
    if (!tokens || !selected) return
    setBusy(true)
    setError('')
    try {
      const updated = await request<Assignment>(
        `/api/mobile/training/assignments/${selected.id}/events/${event.id}`,
        { method: 'POST' },
        tokens,
        tokenLifecycle,
      )
      if (!tokenLifecycle.isCurrent()) return
      setSelected(updated)
      setAvailableEvents([])
      const refreshed = await request<Overview>('/api/mobile/training', {}, tokens, tokenLifecycle)
      if (!tokenLifecycle.isCurrent()) return
      setOverview(refreshed)
    } catch (selectError) {
      if (tokenLifecycle.isCurrent()) setError(messageFrom(selectError))
    } finally {
      if (tokenLifecycle.isCurrent()) setBusy(false)
    }
  }

  async function checkInByQr(rawValue: string) {
    if (!tokens) return false
    const qrToken = extractQrToken(rawValue)
    const checkInCode = extractCheckInCode(rawValue)
    if (!qrToken && !checkInCode) {
      setError(t('Введите 6-значный код мероприятия или вставьте ссылку из QR-кода.'))
      return false
    }
    setBusy(true)
    setError('')
    try {
      const updated = await request<Assignment>(
        qrToken
          ? `/api/mobile/training/events/check-in/${qrToken}`
          : `/api/mobile/training/events/check-in-code/${checkInCode}`,
        { method: 'POST' },
        tokens,
        tokenLifecycle,
      )
      if (!tokenLifecycle.isCurrent()) return false
      setSelected(updated)
      const refreshed = await request<Overview>('/api/mobile/training', {}, tokens, tokenLifecycle)
      if (!tokenLifecycle.isCurrent()) return false
      setOverview(refreshed)
      setAttendanceOpen(false)
      navigate(`/learn/course/${updated.id}`)
      return true
    } catch (checkInError) {
      if (tokenLifecycle.isCurrent()) setError(messageFrom(checkInError))
      return false
    } finally {
      if (tokenLifecycle.isCurrent()) setBusy(false)
    }
  }

  async function completeStage(stage: Stage) {
    if (!tokens || !selected) return
    setBusy(true)
    setError('')
    try {
      const updated = await request<Assignment>(
        `/api/mobile/training/assignments/${selected.id}/stages/${stage.id}`,
        { method: 'PATCH', body: JSON.stringify({ progressPct: 100 }) },
        tokens,
        tokenLifecycle,
      )
      if (!tokenLifecycle.isCurrent()) return
      setSelected(updated)
      const refreshed = await request<Overview>('/api/mobile/training', {}, tokens, tokenLifecycle)
      if (!tokenLifecycle.isCurrent()) return
      setOverview(refreshed)
    } catch (completeError) {
      if (tokenLifecycle.isCurrent()) setError(messageFrom(completeError))
    } finally {
      if (tokenLifecycle.isCurrent()) setBusy(false)
    }
  }

  async function saveLessonProgress(
    stage: Stage,
    lesson: Lesson,
    progressPct: number,
    positionSeconds: number,
    refreshOverview = false,
    mediaDurationSeconds?: number,
  ) {
    if (!tokens || !selected) return null
    try {
      const updated = await request<Assignment>(
        `/api/mobile/training/assignments/${selected.id}/stages/${stage.id}/lessons/${lesson.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            progressPct: Math.min(100, Math.max(0, Math.round(progressPct))),
            positionSeconds: Math.max(0, Math.round(positionSeconds)),
            ...(mediaDurationSeconds && mediaDurationSeconds > 0
              ? { mediaDurationSeconds: Math.round(mediaDurationSeconds) }
              : {}),
          }),
        },
        tokens,
        tokenLifecycle,
      )
      if (!tokenLifecycle.isCurrent()) return null
      setSelected(updated)
      // The server accepted the save, so the reason it refused an earlier one no longer holds.
      if (progressError.current) {
        const stale = progressError.current
        progressError.current = ''
        setError((current) => (current === stale ? '' : current))
      }
      if (refreshOverview) {
        const refreshed = await request<Overview>(
          '/api/mobile/training',
          {},
          tokens,
          tokenLifecycle,
        )
        if (!tokenLifecycle.isCurrent()) return null
        setOverview(refreshed)
      }
      return updated
    } catch (saveError) {
      if (tokenLifecycle.isCurrent()) {
        progressError.current = messageFrom(saveError)
        setError(progressError.current)
      }
      return null
    }
  }

  async function submitLessonQuiz(stage: Stage, lesson: Lesson, answers: Record<string, number>) {
    if (!tokens || !selected) return null
    try {
      const result = await request<QuizSubmissionResult>(
        `/api/mobile/training/assignments/${selected.id}/stages/${stage.id}/lessons/${lesson.id}/quiz`,
        { method: 'POST', body: JSON.stringify({ answers }) },
        tokens,
        tokenLifecycle,
      )
      if (!tokenLifecycle.isCurrent()) return null
      setSelected(result.assignment)
      const refreshed = await request<Overview>('/api/mobile/training', {}, tokens, tokenLifecycle)
      if (!tokenLifecycle.isCurrent()) return null
      setOverview(refreshed)
      return result
    } catch (quizError) {
      if (tokenLifecycle.isCurrent()) setError(messageFrom(quizError))
      return null
    }
  }

  async function logout() {
    const activeTokens = tokens
    clearSession()
    setPassword('')
    navigate('/learn')
    try {
      if (activeTokens) {
        await request('/api/mobile/auth/logout', { method: 'POST' }, activeTokens)
      }
    } catch {
      // Local logout must always succeed even when the server is unavailable.
    }
  }

  if (!tokens) {
    return (
      <LearnerAuthLayout>
        <div className="learner-auth-card">
          <div className="learner-auth-brand-panel">
            {newYearSeason() && <WinterScene />}
            <div>
              <div className="flex items-center gap-2.5 text-white">
                <BookOpen size={26} className="text-brand-green-300" aria-hidden="true" />
                <div>
                  <div className="text-xl font-bold tracking-tight">ePharm</div>
                  <div className="text-xs font-medium text-white/60">
                    {t('Обучение фармацевтов')}
                  </div>
                </div>
              </div>
              <h2 className="mt-16 max-w-sm text-[34px] font-bold leading-[1.15] text-white">
                {t('Развивайтесь в профессии каждый день')}
              </h2>
              <p className="mt-4 max-w-sm text-[15px] leading-6 text-white/70">
                {t(
                  'Курсы, очные мероприятия, сертификаты и полезные материалы — в одном защищённом кабинете.',
                )}
              </p>
            </div>
            {/* Three steps as one quiet list, not three identical cards. */}
            <ol className="space-y-3 text-sm font-medium text-white/80">
              {[t('Обучайтесь'), t('Закрепляйте'), t('Получайте сертификат')].map(
                (label, index) => (
                  <li key={label} className="flex items-center gap-3">
                    <span className="w-5 font-bold tabular-nums text-brand-green-300">
                      {index + 1}
                    </span>
                    {label}
                  </li>
                ),
              )}
            </ol>
          </div>

          <div className="learner-auth-form-panel relative">
            <LanguageSwitcher
              className="absolute right-4 top-4 sm:right-5 sm:top-5"
              onPick={pickLanguage}
            />
            <div className="mx-auto w-full max-w-[400px]">
              <div className="flex items-center gap-2 text-brand-green-700 md:hidden">
                <BookOpen size={22} aria-hidden="true" />
                <span className="text-lg font-bold tracking-tight text-ink-900">ePharm</span>
              </div>
              <h1 className="mt-8 text-[28px] font-bold leading-tight tracking-tight text-ink-900 md:mt-0">
                {t('Вход для фармацевта')}
              </h1>
              <p className="mt-2 text-[15px] leading-6 text-ink-500">
                {t('Введите ИИН или номер телефона и пароль.')}
              </p>
              {error && <ErrorMessage text={error} />}
              <form className="mt-7 space-y-4" onSubmit={login} noValidate>
                <LoginIdField
                  label={t('ИИН или номер телефона')}
                  hint={t('ИИН или +7 7XX XXX XX XX')}
                  value={loginId}
                  onChange={changeLoginId}
                  t={t}
                />
                <PasswordField
                  label={t('Пароль')}
                  value={password}
                  onChange={setPassword}
                  visible={showPassword}
                  onToggle={() => setShowPassword((current) => !current)}
                  autoComplete="current-password"
                  t={t}
                />
                <button
                  className="btn btn-primary btn-lg w-full"
                  disabled={busy || !parseLoginIdentifier(loginId) || password.length < 4}
                >
                  {busy && <Loader2 className="animate-spin" size={18} aria-hidden="true" />}
                  {busy ? t('Входим…') : t('Войти')}
                </button>
              </form>
              <div
                role="note"
                className="mt-6 flex items-start gap-3 rounded-xl bg-brand-green-50 px-4 py-3.5 text-sm leading-6 text-ink-700"
              >
                <Lock className="mt-1 shrink-0 text-brand-green-700" size={16} aria-hidden="true" />
                <span>
                  {t(
                    'Нет пароля? Задайте его на кассе: откройте окно ePharm (значок у часов), внизу в блоке «Заполните профиль» укажите телефон и пароль.',
                  )}
                </span>
              </div>
              <div className="mt-6 flex items-start gap-2 text-xs leading-5 text-ink-400">
                <ShieldCheck className="mt-0.5 shrink-0" size={15} aria-hidden="true" />
                {t('Пароль передаётся по защищённому соединению. Не сообщайте его другим людям.')}
              </div>
            </div>
          </div>
          {newYearSeason() && (
            <div className="ny-auth-strip md:hidden">
              <WinterScene />
            </div>
          )}
        </div>
      </LearnerAuthLayout>
    )
  }

  const season = newYearSeason()
  const sectionTitle: Record<PortalSection, string> = {
    home: pharmacist?.name || t('Фармацевт'),
    earn: t('Бонусы'),
    training: t('Обучение'),
    recommendations: t('Что предлагать'),
    certificates: t('Сертификаты'),
    profile: t('Профиль'),
  }

  return (
    <LearnerLayout festive={!selected && !!season}>
      <div className="learner-app-frame">
        {!selected && (
          <PortalNavigation
            active={portalSection}
            pharmacist={pharmacist}
            onLogout={logout}
            onNavigate={(section) => navigate(section === 'home' ? '/learn' : `/learn/${section}`)}
          />
        )}
        <div
          className={`learner-content min-w-0 pb-24 lg:pb-4 ${selected ? 'is-focus lg:col-span-2 lg:mx-auto lg:w-full lg:max-w-6xl' : ''}`}
        >
          {/* In a course or lesson the page has its own back button and title: the portal header there only repeated
              the course name and took a third of a phone screen (29.11.2026: «в Header некрасиво»). */}
          {!selected && (
            <header
              className={`learner-page-header ${smartHeader.hidden ? 'is-hidden' : ''} ${smartHeader.floating ? 'is-floating' : ''}`}
            >
              <div className="min-w-0">
                <div className="hidden text-xs font-semibold text-ink-400 sm:block">
                  {t('Кабинет фармацевта')}
                </div>
                <h1 className="truncate text-2xl font-bold tracking-tight text-ink-900 sm:mt-0.5 sm:text-[28px]">
                  {sectionTitle[portalSection]}
                </h1>
                {portalSection === 'home' && (
                  <p className="mt-0.5 break-words text-sm text-ink-500">
                    {pharmacist?.pharmacyName || t('Аптека не назначена')}
                    {pharmacist?.city ? ` • ${pharmacist.city}` : ''}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  className="btn btn-ghost btn-md hidden shrink-0 sm:inline-flex"
                  disabled={busy}
                  onClick={refreshPortal}
                >
                  <RefreshCw className={busy ? 'animate-spin' : ''} size={16} aria-hidden="true" />{' '}
                  {t('Обновить')}
                </button>
                <LanguageSwitcher compact onPick={pickLanguage} />
                <button
                  className="btn btn-ghost btn-icon shrink-0 lg:hidden"
                  onClick={() => void logout()}
                  aria-label={t('Выйти')}
                >
                  <LogOut size={19} aria-hidden="true" />
                </button>
              </div>
            </header>
          )}

          {!loading && pharmacist?.status === 'pending' && (
            <div
              role="status"
              aria-labelledby="learner-account-pending"
              className="mb-4 rounded-2xl bg-white p-4 text-sm leading-6 text-ink-700 shadow-card"
            >
              <p id="learner-account-pending" className="font-bold">
                {t('Вход выполнен. Аккаунт ожидает подтверждения HQ.')}
              </p>
              <p>
                {t(
                  'Попросите ответственного в аптеке передать запрос в HQ для проверки и назначения аптеки. Повторная регистрация не нужна. Баланс и рекомендации откроются после активации.',
                )}
              </p>
            </div>
          )}
          {error && <ErrorMessage id={PAGE_ERROR_ID} text={error} />}
          {!loading &&
            !selected &&
            !taskId &&
            !monthlyVisit &&
            portalSection === 'home' &&
            season && (
              <NewYearHero season={season}>
                {pharmacist?.status !== 'pending' && (
                  <MonthBonus fetchJson={earnFetch} onOpen={() => navigate('/learn/earn')} />
                )}
              </NewYearHero>
            )}
          {!loading && !selected && !taskId && portalSection === 'home' && (
            <InstallAppCard className="mb-4" />
          )}
          {!loading && !selected && !taskId && portalSection === 'home' && (
            <button
              className={`btn btn-md mb-4 ${monthlyVisit ? 'btn-ghost -ml-2' : 'btn-outline w-full justify-start sm:w-auto'}`}
              onClick={() => navigate(monthlyVisit ? '/learn' : '/learn/merch/visits')}
            >
              {monthlyVisit ? (
                <ArrowLeft size={17} aria-hidden="true" />
              ) : (
                <Camera size={17} aria-hidden="true" />
              )}
              {monthlyVisit ? t('На главную') : t('Фотоотчёт аптеки')}
            </button>
          )}
          {loading ? (
            <PortalSkeleton label={t('Загружаем обучение…')} />
          ) : monthlyVisit ? (
            <MonthlyVisitPanel
              key={`${sessionEpoch}:monthly-visit`}
              request={merchRequest}
              onStarted={(id) => navigate(`/learn/merch/tasks/${encodeURIComponent(id)}`)}
            />
          ) : taskId ? (
            <LearnerMerchTask
              key={`${sessionEpoch}:${taskId}`}
              id={taskId}
              request={merchRequest}
              form={merchForm}
              photo={merchPhoto}
            />
          ) : selected && lessonId ? (
            <LessonPage
              assignment={selected}
              lessonId={lessonId}
              busy={busy}
              tokens={tokens}
              lifecycle={tokenLifecycle}
              reviewer={!!pharmacist?.courseReviewer}
              onBack={() => navigate(`/learn/course/${selected.id}`)}
              onOpenLesson={(nextLessonId) =>
                navigate(`/learn/course/${selected.id}/lesson/${nextLessonId}`)
              }
              onSaveProgress={saveLessonProgress}
              onSubmitQuiz={submitLessonQuiz}
            />
          ) : selected ? (
            <AssignmentView
              assignment={selected}
              busy={busy}
              availableEvents={availableEvents}
              eventsLoading={eventsLoading}
              onBack={() => {
                setSelected(null)
                navigate('/learn/training')
              }}
              onStart={() => startAssignment(selected)}
              onSelectEvent={selectTrainingEvent}
              onCheckIn={() => setAttendanceOpen(true)}
              onOpenLesson={(nextLessonId) =>
                navigate(`/learn/course/${selected.id}/lesson/${nextLessonId}`)
              }
              onComplete={completeStage}
            />
          ) : portalSection === 'earn' && tokens ? (
            <EarnSection fetchJson={earnFetch} preLaunch={personalBalance?.preLaunch === true} />
          ) : portalSection === 'recommendations' ? (
            <RecommendationsView
              recommendations={personalRecommendations}
              loading={personalDataLoading}
              error={recommendationsError}
              onRetry={refreshPortal}
              tokens={tokens}
              lifecycle={tokenLifecycle}
            />
          ) : portalSection === 'certificates' ? (
            <CertificatesView
              certificates={overview?.certificates ?? []}
              onOpenTraining={() => navigate('/learn/training')}
            />
          ) : portalSection === 'profile' ? (
            <ProfileView
              pharmacist={pharmacist}
              overview={overview}
              balance={personalBalance}
              balanceLoading={personalDataLoading}
              balanceError={balanceError}
              request={merchRequest}
              onRetry={refreshPortal}
              onLogout={logout}
              onPickLanguage={pickLanguage}
            />
          ) : (
            <OverviewView
              section={portalSection === 'training' ? 'training' : 'home'}
              loadedAt={portalLoadedAt}
              festive={!!season}
              monthBonus={
                season || pharmacist?.status === 'pending' ? null : (
                  <MonthBonus fetchJson={earnFetch} onOpen={() => navigate('/learn/earn')} />
                )
              }
              onOpenTraining={() => navigate('/learn/training')}
              overview={overview}
              balance={personalBalance}
              personalDataLoading={personalDataLoading}
              balanceError={balanceError}
              busy={busy}
              onRetryPersonalData={refreshPortal}
              onOpen={openAssignment}
              onOpenLesson={(assignment, nextLessonId) =>
                navigate(`/learn/course/${assignment.id}/lesson/${nextLessonId}`)
              }
            />
          )}
        </div>
      </div>
      {attendanceOpen && (
        <AttendanceDialog
          busy={busy}
          onClose={() => setAttendanceOpen(false)}
          onSubmit={checkInByQr}
        />
      )}
    </LearnerLayout>
  )
}

function LearnerAuthLayout({ children }: { children: React.ReactNode }) {
  // The sign-in page too: a pharmacist often adds the site to the home screen before signing in.
  useLearnerPwa()
  const season = newYearSeason()
  return (
    <main className={`learner-auth-shell ${season ? 'is-new-year' : ''}`}>
      {season && <Snow color="#ffffff" />}
      {season && <Garland />}
      {children}
    </main>
  )
}

function LanguageSwitcher({
  className = '',
  compact = false,
  onPick,
}: {
  className?: string
  compact?: boolean
  /** Called when the pharmacist picks the other language (the cabinet then keeps it on the card). */
  onPick?: (language: Lang) => void
}) {
  const language = useUiStore((state) => state.language)
  const setLanguage = useUiStore((state) => state.setLanguage)
  return (
    <div
      className={`inline-flex rounded-xl bg-paper p-1 ${className}`}
      role="group"
      aria-label="Тіл / Язык"
    >
      {(
        [
          ['ru', compact ? 'RU' : 'Рус'],
          ['kk', compact ? 'ҚАЗ' : 'Қаз'],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          className={`min-h-9 min-w-[40px] rounded-lg px-2.5 text-xs font-bold transition ${language === value ? 'bg-white text-ink-900 shadow-card' : 'text-ink-500 hover:text-ink-900'}`}
          aria-pressed={language === value}
          onClick={() => {
            setLanguage(value)
            if (value !== language) onPick?.(value)
          }}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function LearnerLayout({
  children,
  festive = false,
}: {
  children: React.ReactNode
  /** The New Year look; a course page stays calm for reading. */
  festive?: boolean
}) {
  useLearnerPwa()
  return (
    <main
      className={`learner-portal-shell min-h-screen w-full overflow-x-clip px-3 py-3 sm:px-6 sm:py-6 lg:px-5 lg:py-5 ${festive ? 'is-new-year' : ''}`}
    >
      {festive && <Garland />}
      {festive && <Snow color="#bcd6e3" density={0.4} className="ny-page-snow" />}
      {children}
    </main>
  )
}

/** Page placeholder while the cabinet loads: the shape of the page instead of a spinner. */
function PortalSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">{label}</span>
      <div
        className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]"
        aria-hidden="true"
      >
        <div className="space-y-4 rounded-[20px] bg-white p-5 shadow-card">
          <div className="learner-skeleton h-4 w-32" />
          <div className="learner-skeleton h-7 w-3/4" />
          <div className="learner-skeleton h-2 w-full" />
          <div className="learner-skeleton h-11 w-44 rounded-xl" />
        </div>
        <div className="space-y-3 rounded-[20px] bg-white p-5 shadow-card">
          <div className="learner-skeleton h-4 w-24" />
          <div className="learner-skeleton h-9 w-40" />
          <div className="learner-skeleton h-4 w-2/3" />
        </div>
      </div>
      <div className="space-y-3 rounded-[20px] bg-white p-5 shadow-card" aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-center gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="learner-skeleton h-4 w-2/3" />
              <div className="learner-skeleton h-3 w-1/3" />
            </div>
            <div className="learner-skeleton h-9 w-24 rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  )
}

function ErrorMessage({ text, id }: { text: string; id?: string }) {
  return (
    <div
      id={id}
      role="alert"
      className="mt-5 flex items-start gap-2.5 rounded-xl bg-surface-danger px-4 py-3 text-sm font-semibold leading-6 text-accent-danger"
    >
      <AlertCircle className="mt-1 shrink-0" size={16} aria-hidden="true" />
      {text}
    </div>
  )
}

function PortalNavigation({
  active,
  pharmacist,
  onLogout,
  onNavigate,
}: {
  active: PortalSection
  pharmacist: Pharmacist | null
  onLogout: () => void | Promise<void>
  onNavigate: (section: PortalSection) => void
}) {
  const t = useLearnerT()
  const items = [
    { id: 'home' as const, label: t('Главная'), icon: Home },
    // «Бонусы» instead of «Советы» (owner, 26.11.2026): bonus products, own sales, leaderboards.
    { id: 'earn' as const, label: t('Бонусы'), icon: Coins },
    { id: 'training' as const, label: t('Обучение'), icon: GraduationCap },
    // «Советы» are out of the menu for now (owner, 26.11.2026); /learn/recommendations still opens the page.
    { id: 'certificates' as const, label: t('Сертификаты'), icon: Award },
    { id: 'profile' as const, label: t('Профиль'), icon: UserRound },
  ]
  return (
    <nav className="learner-navigation" aria-label={t('Разделы приложения')}>
      <div className="hidden lg:block">
        <div className="flex items-center gap-2.5 px-3 pb-8 pt-1">
          <BookOpen size={24} className="text-brand-green-700" aria-hidden="true" />
          <div>
            <div className="text-lg font-bold leading-tight tracking-tight text-ink-900">
              ePharm
            </div>
            <div className="text-xs font-medium text-ink-400">{t('Фармацевт')}</div>
          </div>
        </div>
      </div>
      {/* Each tab at least as wide as its label, the rest shared equally: «Сертификаты» and
          «Сертификаттар» were cut at phone width (26.11.2026). Below 320 px equal columns again; with
          enlarged system text the bar scrolls sideways instead of pushing a tab off-screen. */}
      <div className="mx-auto grid max-w-6xl grid-cols-[repeat(5,minmax(max-content,1fr))] gap-1 overflow-x-auto no-scrollbar max-[319px]:grid-cols-5 lg:mx-0 lg:overflow-visible lg:flex lg:w-full lg:flex-col lg:gap-1">
        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`learner-nav-item ${active === id ? 'is-active' : ''}`}
            onClick={() => onNavigate(id)}
            aria-current={active === id ? 'page' : undefined}
          >
            <Icon size={20} aria-hidden="true" />
            <span className="max-w-full truncate">{label}</span>
          </button>
        ))}
      </div>
      <div className="mt-auto hidden pt-4 lg:block">
        <div className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-ink-700 shadow-card">
            {(pharmacist?.name || 'Ф').slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="break-words text-[13px] font-semibold leading-5 text-ink-900">
              {pharmacist?.name || t('Фармацевт')}
            </div>
            <div className="mt-0.5 truncate text-xs text-ink-400">
              {pharmacist?.pharmacyName || t('Аптека не назначена')}
            </div>
          </div>
          <button
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-400 transition hover:bg-white hover:text-ink-900"
            onClick={() => void onLogout()}
            aria-label={t('Выйти')}
            title={t('Выйти')}
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </nav>
  )
}

export function CatalogView({ tokens, lifecycle }: { tokens: Tokens; lifecycle: TokenLifecycle }) {
  const t = useLearnerT()
  const [query, setQuery] = useState('')
  const [page, setPage] = useState<CatalogPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<CatalogDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setError('')
      try {
        const params = new URLSearchParams({ limit: '48', offset: '0' })
        if (query.trim()) params.set('q', query.trim())
        const result = await request<CatalogPage>(
          `/api/mobile/catalog/products?${params}`,
          {},
          tokens,
          lifecycle,
        )
        if (!cancelled) setPage(result)
      } catch (loadError) {
        if (!cancelled) setError(messageFrom(loadError))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [lifecycle, query, tokens])

  async function openProduct(product: CatalogProduct) {
    setDetailLoading(true)
    setError('')
    try {
      const detail = await request<CatalogDetail>(
        `/api/mobile/catalog/products/${encodeURIComponent(product.id)}`,
        {},
        tokens,
        lifecycle,
      )
      setSelected(detail)
    } catch (loadError) {
      setError(messageFrom(loadError))
    } finally {
      setDetailLoading(false)
    }
  }

  return (
    <section>
      <div className="mb-5 rounded-2xl bg-white p-4 shadow-card sm:p-5">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-400"
            size={19}
          />
          <input
            className="inp h-12 w-full pl-11"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Название, бренд или МНН')}
            aria-label={t('Поиск препаратов')}
          />
        </label>
        <div className="mt-3 flex items-center justify-between text-xs font-semibold text-ink-400">
          <span>{t('Каталог аптечной сети: препараты, цены и наличие')}</span>
          {page && <span>{t('{count} товаров', { count: page.total })}</span>}
        </div>
      </div>

      {error && <ErrorMessage text={error} />}
      {loading ? (
        <div className="flex items-center justify-center py-24 text-ink-500">
          <Loader2 className="mr-2 animate-spin" size={20} /> {t('Загружаем каталог…')}
        </div>
      ) : !page?.items.length ? (
        <div className="rounded-2xl bg-white p-10 text-center shadow-card">
          <Pill className="mx-auto text-ink-300" size={38} />
          <p className="mt-3 font-bold text-ink-700">{t('Препараты не найдены')}</p>
          <p className="mt-1 text-sm text-ink-400">{t('Измените поисковый запрос')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {page.items.map((product) => (
            <CatalogProductCard
              key={product.id}
              product={product}
              onOpen={() => void openProduct(product)}
            />
          ))}
        </div>
      )}
      {detailLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/45">
          <Loader2 className="animate-spin text-white" size={36} />
        </div>
      )}
      {selected && <CatalogProductDialog product={selected} onClose={() => setSelected(null)} />}
    </section>
  )
}

function CatalogProductCard({ product, onOpen }: { product: CatalogProduct; onOpen: () => void }) {
  const t = useLearnerT()
  const image = proxyMedia(product.imageUrl)
  const price = product.price ?? product.priceMin
  return (
    <button
      className="group overflow-hidden rounded-2xl bg-white text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-fab"
      onClick={onOpen}
    >
      <div className="relative aspect-square overflow-hidden bg-paper-hover">
        <CatalogProductImage
          src={image}
          name={product.name}
          className="h-full w-full object-contain p-3 transition duration-300 group-hover:scale-105"
          fallbackClassName="text-4xl"
        />
        {product.rxOtc && (
          <span className="absolute left-2 top-2 rounded-lg bg-white/90 px-2 py-1 text-[10px] font-bold text-brand-green-700">
            {product.rxOtc.toUpperCase()}
          </span>
        )}
      </div>
      <div className="p-3.5">
        <p className="truncate text-[11px] font-bold uppercase tracking-wide text-ink-400">
          {product.brand || product.category || 'ePharm'}
        </p>
        <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold leading-5 text-ink-900 group-hover:text-brand-green-700">
          {product.name}
        </h3>
        <div className="mt-3 flex items-end justify-between gap-2">
          <span className="text-sm font-bold text-brand-green-700">
            {price != null ? formatKzt(price) : t('Цена уточняется')}
          </span>
          <ChevronRight className="shrink-0 text-ink-300" size={18} />
        </div>
      </div>
    </button>
  )
}

function CatalogProductDialog({
  product,
  onClose,
}: {
  product: CatalogDetail
  onClose: () => void
}) {
  const t = useLearnerT()
  const image = proxyMedia(product.imageUrl || product.images?.[0])
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/55 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose()
      }}
    >
      <section
        className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white shadow-fab"
        role="dialog"
        aria-modal="true"
        aria-labelledby="catalog-product-title"
      >
        <div className="sticky top-0 z-10 flex justify-end bg-white/90 p-3 backdrop-blur">
          <button
            className="btn btn-ghost h-10 w-10 rounded-full p-0"
            onClick={onClose}
            aria-label={t('Закрыть карточку')}
          >
            <X size={20} />
          </button>
        </div>
        <div className="grid gap-6 px-5 pb-7 sm:grid-cols-[280px_1fr] sm:px-8">
          <div className="aspect-square overflow-hidden rounded-2xl bg-paper-hover">
            <CatalogProductImage
              src={image}
              name={product.name}
              className="h-full w-full object-contain p-5"
              fallbackClassName="text-6xl"
            />
          </div>
          <div>
            <div className="flex flex-wrap gap-2">
              {product.rxOtc && (
                <span className="chip chip-green">{product.rxOtc.toUpperCase()}</span>
              )}
              {product.category && <span className="chip chip-ink">{product.category}</span>}
              {product.hasActiveCampaign && <span className="chip chip-blue">{t('Акция')}</span>}
            </div>
            <h2
              id="catalog-product-title"
              className="mt-3 text-2xl font-bold leading-tight text-ink-900"
            >
              {product.name}
            </h2>
            {product.brand && (
              <p className="mt-2 font-bold text-brand-green-700">{product.brand}</p>
            )}
            <div className="mt-5 text-2xl font-bold text-ink-900">
              {product.price != null ? formatKzt(product.price) : t('Цена уточняется')}
            </div>
            {product.bonus != null && product.bonus > 0 && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand-green-700 px-4 py-3 font-bold text-white">
                <Gift size={18} /> {t('Бонус {value}', { value: formatKzt(product.bonus) })}
              </div>
            )}
            <dl className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
              {product.mnn && (
                <div>
                  <dt className="font-bold text-ink-400">{t('МНН')}</dt>
                  <dd className="mt-1 font-semibold text-ink-700">{product.mnn}</dd>
                </div>
              )}
              {product.manufacturer && (
                <div>
                  <dt className="font-bold text-ink-400">{t('Производитель')}</dt>
                  <dd className="mt-1 font-semibold text-ink-700">{product.manufacturer}</dd>
                </div>
              )}
              {product.country && (
                <div>
                  <dt className="font-bold text-ink-400">{t('Страна')}</dt>
                  <dd className="mt-1 font-semibold text-ink-700">{product.country}</dd>
                </div>
              )}
              {product.barcode && (
                <div>
                  <dt className="font-bold text-ink-400">{t('Штрихкод')}</dt>
                  <dd className="mt-1 font-mono font-semibold text-ink-700">{product.barcode}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
        {(product.description || product.keyFacts?.length) && (
          <div className="border-t border-ink-100 px-5 py-6 sm:px-8">
            <h3 className="font-bold text-ink-900">{t('О препарате')}</h3>
            {product.description && (
              <p className="mt-3 whitespace-pre-line text-sm leading-6 text-ink-600">
                {product.description}
              </p>
            )}
            {!!product.keyFacts?.length && (
              <ul className="mt-4 space-y-2">
                {product.keyFacts.map((fact) => (
                  <li key={fact} className="flex gap-2 text-sm text-ink-600">
                    <CheckCircle2 className="mt-0.5 shrink-0 text-brand-green-600" size={17} />
                    {fact}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  )
}

function CatalogProductImage({
  src,
  name,
  className,
  fallbackClassName,
}: {
  src: string
  name: string
  className: string
  fallbackClassName: string
}) {
  const [failedSrc, setFailedSrc] = useState('')

  if (!src || failedSrc === src) {
    return (
      <div
        className={`flex h-full items-center justify-center font-bold text-brand-green-600 ${fallbackClassName}`}
      >
        {name.trim().slice(0, 1).toUpperCase() || 'E'}
      </div>
    )
  }

  return (
    <img
      className={className}
      src={src}
      alt={name}
      loading="lazy"
      onError={() => setFailedSrc(src)}
    />
  )
}

export function ReceiptsView({ tokens, lifecycle }: { tokens: Tokens; lifecycle: TokenLifecycle }) {
  const t = useLearnerT()
  const [receipts, setReceipts] = useState<MobileReceipt[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  const loadReceipts = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setReceipts(await request<MobileReceipt[]>('/api/mobile/receipts', {}, tokens, lifecycle))
    } catch (loadError) {
      setError(messageFrom(loadError))
    } finally {
      setLoading(false)
    }
  }, [lifecycle, tokens])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadReceipts(), 0)
    return () => window.clearTimeout(timer)
  }, [loadReceipts])

  async function uploadReceipt() {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const body = new FormData()
      body.append('file', file)
      const created = await requestForm<MobileReceipt>(
        '/api/mobile/receipts',
        body,
        tokens,
        lifecycle,
      )
      setReceipts((current) => [created, ...current.filter((item) => item.id !== created.id)])
      setFile(null)
    } catch (uploadError) {
      setError(messageFrom(uploadError))
    } finally {
      setUploading(false)
    }
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[360px_1fr]">
      <div>
        <div className="rounded-2xl bg-white p-5 shadow-card lg:sticky lg:top-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-green-100 text-brand-green-700">
            <Camera size={24} />
          </div>
          <h2 className="mt-4 text-lg font-bold text-ink-900">{t('Загрузить чек')}</h2>
          <p className="mt-2 text-sm leading-6 text-ink-500">
            {t('Сфотографируйте чек целиком. Аптека и подходящие акции определятся автоматически.')}
          </p>
          <label className="mt-5 flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-ink-200 bg-paper-hover p-4 text-center transition hover:border-brand-green-400">
            <Upload className="text-brand-green-600" size={28} />
            <span className="mt-2 text-sm font-bold text-ink-700">
              {file ? file.name : t('Выбрать фото чека')}
            </span>
            <span className="mt-1 text-xs text-ink-400">{t('JPG, PNG или HEIC')}</span>
            <input
              className="sr-only"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <button
            className="btn btn-primary btn-md mt-4 w-full"
            disabled={!file || uploading}
            onClick={() => void uploadReceipt()}
          >
            {uploading ? <Loader2 className="animate-spin" size={18} /> : <Upload size={18} />}{' '}
            {uploading ? t('Отправляем…') : t('Отправить на проверку')}
          </button>
          {error && <ErrorMessage text={error} />}
        </div>
      </div>
      <div>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink-900">{t('История чеков')}</h2>
          <button className="btn btn-ghost" disabled={loading} onClick={() => void loadReceipts()}>
            <RefreshCw className={loading ? 'animate-spin' : ''} size={17} /> {t('Обновить')}
          </button>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-20 text-ink-500">
            <Loader2 className="mr-2 animate-spin" size={20} /> {t('Загружаем чеки…')}
          </div>
        ) : receipts.length === 0 ? (
          <div className="rounded-2xl bg-white p-10 text-center shadow-card">
            <ReceiptText className="mx-auto text-ink-300" size={38} />
            <p className="mt-3 font-bold text-ink-700">{t('Чеков пока нет')}</p>
            <p className="mt-1 text-sm text-ink-400">{t('Загруженные чеки появятся здесь')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {receipts.map((receipt) => (
              <ReceiptCard key={receipt.id} receipt={receipt} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function ReceiptCard({ receipt }: { receipt: MobileReceipt }) {
  const t = useLearnerT()
  const status =
    receipt.status === 'confirmed'
      ? {
          label: t('Подтверждён'),
          classes: 'bg-brand-green-100 text-brand-green-700',
          icon: CheckCircle2,
        }
      : receipt.status === 'rejected'
        ? {
            label: t('Отклонён'),
            classes: 'bg-surface-danger text-accent-danger',
            icon: AlertCircle,
          }
        : { label: t('На проверке'), classes: 'bg-blue-50 text-blue-700', icon: Clock3 }
  const StatusIcon = status.icon
  return (
    <article className="rounded-2xl bg-white p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-bold text-ink-900">
            {receipt.productName || t('Фискальный чек')}
          </h3>
          <p className="mt-1 text-xs font-semibold text-ink-400">
            {formatDateTime(receipt.createdAt)} · {receipt.pharmacyName}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${status.classes}`}
        >
          <StatusIcon size={14} />
          {status.label}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-paper-hover p-3 text-sm">
        <div>
          <div className="text-xs font-bold text-ink-400">{t('Сумма')}</div>
          <div className="mt-1 font-bold text-ink-900">{formatKzt(receipt.amount)}</div>
        </div>
        <div>
          <div className="text-xs font-bold text-ink-400">{t('Бонус')}</div>
          <div className="mt-1 font-bold text-brand-green-700">
            {formatKzt(receipt.bonusCredited || receipt.bonus)}
          </div>
        </div>
      </div>
      {receipt.rejectedReason && (
        <p className="mt-3 rounded-xl bg-surface-danger px-3 py-2 text-xs font-semibold text-accent-danger">
          {receipt.rejectedReason}
        </p>
      )}
    </article>
  )
}

function ProfileView({
  pharmacist,
  overview,
  balance,
  balanceLoading,
  balanceError,
  request,
  onRetry,
  onLogout,
  onPickLanguage,
}: {
  pharmacist: Pharmacist | null
  overview: Overview | null
  balance: PersonalBalance | null
  balanceLoading: boolean
  balanceError: string
  request: <T>(path: string, init?: RequestInit) => Promise<T>
  onRetry: () => void | Promise<void>
  onLogout: () => void | Promise<void>
  onPickLanguage?: (language: Lang) => void
}) {
  const t = useLearnerT()
  // Same source as the home and course pages (GET /api/mobile/training), not the stored counters of
  // the profile, which only ever grow (26.11.2026: «2 из 10» with the only course done).
  const courses = (overview?.assignments ?? []).filter(
    (assignment) => assignment.status !== 'cancelled',
  )
  const coursesDone = courses.filter((assignment) => assignment.status === 'completed').length
  return (
    <section className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      <div className="min-w-0 self-start rounded-[20px] bg-white p-5 shadow-card">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-green-50 text-xl font-bold text-brand-green-800">
            {(pharmacist?.name || 'Ф').slice(0, 1)}
          </div>
          <div className="min-w-0">
            <h2 className="break-words text-lg font-bold leading-6 text-ink-900">
              {pharmacist?.name || t('Фармацевт')}
            </h2>
            <p className="mt-0.5 text-sm text-ink-400">{pharmacist?.tier || 'Silver'} • ePharm</p>
          </div>
        </div>
        <div className="mt-5 rounded-xl bg-paper p-4">
          <div className="text-sm font-semibold text-ink-500">{t('Доступный баланс')}</div>
          {balanceLoading ? (
            <div className="mt-2" role="status">
              <span className="sr-only">{t('Загружаем баланс…')}</span>
              <div className="learner-skeleton h-8 w-36" aria-hidden="true" />
            </div>
          ) : balance ? (
            <>
              <div
                className={`mt-1 text-[28px] font-bold leading-tight tabular-nums ${balance.preLaunch ? 'text-ink-400' : 'text-ink-900'}`}
              >
                {formatKzt(balance.balanceKzt)}
              </div>
              {balance.preLaunch ? <PreLaunchNote className="mt-4" /> : null}
            </>
          ) : (
            <div className="mt-2" role="status">
              <div className="text-sm font-semibold text-accent-danger">
                {balanceError || t('Баланс временно недоступен')}
              </div>
              <button
                type="button"
                className="btn btn-outline btn-md mt-3"
                onClick={() => void onRetry()}
              >
                <RefreshCw size={15} aria-hidden="true" /> {t('Повторить')}
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <div className="rounded-[20px] bg-white p-5 shadow-card">
          <h2 className="text-lg font-bold text-ink-900">{t('Данные фармацевта')}</h2>
          <div className="mt-3 divide-y divide-ink-100/70">
            <ProfileRow
              icon={Phone}
              label={t('Телефон')}
              value={pharmacist?.phone || t('Не указан')}
            />
            <ProfileRow icon={IdCard} label={t('ИИН')} value={pharmacist?.iin || t('Не указан')} />
            <ProfileRow
              icon={Building2}
              label={t('Аптека')}
              value={pharmacist?.pharmacyName || t('Не назначена')}
            />
            <ProfileRow
              icon={MapPin}
              label={t('Город')}
              value={pharmacist?.city || t('Не указан')}
            />
            <ProfileRow
              icon={GraduationCap}
              label={t('Обучение')}
              value={t('{done} из {total} завершено', {
                done: coursesDone,
                total: courses.length,
              })}
            />
            {/* The language is kept on the card: the till shows notices from HQ in it (26.11.2026). */}
            <div
              className="flex flex-wrap items-center gap-3 py-3.5 last:pb-0"
              data-testid="profile-language"
            >
              <Languages className="shrink-0 text-ink-400" size={18} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium text-ink-400">{t('Язык')}</span>
                <span className="mt-0.5 block text-sm font-semibold text-ink-700">
                  {t('Кабинет и уведомления от офиса на кассе')}
                </span>
              </span>
              <LanguageSwitcher onPick={onPickLanguage} />
            </div>
          </div>
        </div>
        {/* Where the name on the card came from, and a full name to propose when it has fewer than two words (26.11.2026). */}
        <IdentityNameClaim request={request} onNameChanged={() => void onRetry()} />
        <section
          aria-label={t('Банковская карта')}
          className="rounded-[20px] bg-white p-5 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-ink-900">{t('Банковская карта')}</h2>
            <span className="rounded-lg bg-paper px-2.5 py-1 text-xs font-semibold text-ink-500">
              {t('Не подключена')}
            </span>
          </div>
          <div className="mt-4 flex items-center gap-3 rounded-xl bg-paper p-4">
            <CreditCard className="shrink-0 text-ink-400" size={22} aria-hidden="true" />
            <div
              className="whitespace-nowrap text-base tracking-[0.1em] text-ink-400"
              aria-hidden="true"
            >
              •••• •••• •••• ••••
            </div>
          </div>
          {/* Payouts are not connected (owner, 26.11.2026): one plain notice, no offer to link a card. */}
          <div
            role="status"
            data-testid="learner-payouts-notice"
            className="mt-4 text-sm leading-6 text-ink-600"
          >
            <p className="font-semibold text-ink-900">
              {t('Функционал выплат находится в разработке')}
            </p>
            <p className="mt-1">
              {t(
                'Привязка карты и выплаты на карту пока недоступны. Реквизиты не запрашиваются и не сохраняются.',
              )}
            </p>
          </div>
        </section>
        <div className="rounded-[20px] bg-white p-5 shadow-card">
          <h2 className="text-lg font-bold text-ink-900">{t('Безопасность')}</h2>
          <p className="mt-2 text-sm leading-6 text-ink-500">
            {t(
              'Профиль синхронизируется с ePharm. Для изменения ФИО, телефона или аптеки обратитесь к администратору.',
            )}
          </p>
          <button
            className="btn btn-outline btn-md mt-4 w-full sm:w-auto"
            onClick={() => void onLogout()}
          >
            <LogOut size={17} aria-hidden="true" /> {t('Выйти из профиля')}
          </button>
        </div>
      </div>
    </section>
  )
}

function ProfileRow({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Phone
  label: string
  value: string
}) {
  return (
    <div className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
      <Icon className="shrink-0 text-ink-400" size={18} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium text-ink-400">{label}</span>
        {/* The whole value, wrapped: the pharmacy with its address was cut with «...» (owner, 26.11.2026). */}
        <span className="mt-0.5 block break-words text-sm font-semibold text-ink-900">{value}</span>
      </span>
    </div>
  )
}

function AttendanceDialog({
  busy,
  onClose,
  onSubmit,
}: {
  busy: boolean
  onClose: () => void
  onSubmit: (value: string) => Promise<boolean>
}) {
  const t = useLearnerT()
  const [value, setValue] = useState('')
  const [scanning, setScanning] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const frameRef = useRef<number | null>(null)
  const valid = extractQrToken(value).length > 0 || extractCheckInCode(value).length === 6

  const stopCamera = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    frameRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setScanning(false)
  }, [])

  useEffect(() => stopCamera, [stopCamera])

  const closeDialog = useCallback(() => {
    stopCamera()
    onClose()
  }, [onClose, stopCamera])

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(t('Браузер не поддерживает доступ к камере. Введите 6-значный код вручную.'))
      return
    }

    setCameraError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      })
      streamRef.current = stream
      setScanning(true)

      const video = videoRef.current
      if (!video) throw new Error('Camera preview is unavailable')
      video.srcObject = stream
      await video.play()

      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('QR scanner is unavailable')

      let lastScanAt = 0
      const scanFrame = async (timestamp: number) => {
        if (!streamRef.current || !videoRef.current) return

        if (
          timestamp - lastScanAt >= 150 &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          lastScanAt = timestamp
          const width = video.videoWidth
          const height = video.videoHeight
          if (width > 0 && height > 0) {
            canvas.width = width
            canvas.height = height
            context.drawImage(video, 0, 0, width, height)
            const image = context.getImageData(0, 0, width, height)
            const decoded = jsQR(image.data, width, height, { inversionAttempts: 'attemptBoth' })
            if (decoded?.data) {
              const decodedValue = decoded.data.trim()
              setValue(decodedValue)
              stopCamera()
              const accepted = await onSubmit(decodedValue)
              if (!accepted)
                setCameraError(
                  t('QR-код распознан, но мероприятие не найдено или посещение уже отмечено.'),
                )
              return
            }
          }
        }

        frameRef.current = requestAnimationFrame(scanFrame)
      }
      frameRef.current = requestAnimationFrame(scanFrame)
    } catch (error) {
      stopCamera()
      const denied =
        error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
      setCameraError(
        denied
          ? t(
              'Доступ к камере запрещён. Разрешите камеру для сайта в настройках браузера или введите код вручную.',
            )
          : t('Не удалось открыть камеру. Проверьте разрешение браузера или введите код вручную.'),
      )
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target && !busy) closeDialog()
      }}
    >
      <section
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-fab sm:p-8"
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-title"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-green-100 text-brand-green-700">
          <QrCode size={28} />
        </div>
        <h2 id="attendance-title" className="mt-5 text-2xl font-bold text-ink-900">
          {t('Отметить посещение')}
        </h2>
        <p className="mt-2 text-sm leading-6 text-ink-500">
          {t(
            'Наведите камеру телефона на QR-код организатора или введите 6-значный код мероприятия. Посещение сразу синхронизируется с приложением.',
          )}
        </p>

        <button
          type="button"
          className="btn btn-outline btn-md mt-5 w-full"
          disabled={busy}
          onClick={scanning ? stopCamera : () => void startCamera()}
        >
          {scanning ? <CameraOff size={18} /> : <Camera size={18} />}
          {scanning ? t('Закрыть камеру') : t('Сканировать QR камерой')}
        </button>

        <div
          className={
            scanning
              ? 'relative mt-4 aspect-[3/4] overflow-hidden rounded-2xl bg-black sm:aspect-video'
              : 'hidden'
          }
        >
          <video
            ref={videoRef}
            className="h-full w-full object-cover"
            autoPlay
            muted
            playsInline
            aria-label={t('Камера для сканирования QR-кода')}
          />
          <div className="pointer-events-none absolute inset-[12%] rounded-2xl border-2 border-white/90 shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />
          <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-xl bg-black/65 px-3 py-2 text-center text-xs font-bold text-white">
            {t('Поместите QR-код в рамку')}
          </div>
        </div>

        {cameraError && (
          <div
            className="mt-4 flex gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold leading-5 text-red-700"
            role="alert"
          >
            <AlertCircle className="mt-0.5 shrink-0" size={17} />
            <span>{cameraError}</span>
          </div>
        )}

        <form
          className="mt-5 space-y-4"
          onSubmit={async (event) => {
            event.preventDefault()
            if (valid) await onSubmit(value)
          }}
        >
          <label className="block text-sm font-bold text-ink-700">
            {t('Код мероприятия или ссылка из QR')}
            <textarea
              className="inp mt-2 min-h-24 w-full resize-y py-3"
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                setCameraError('')
              }}
              placeholder={t('Например, 814523')}
            />
          </label>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              className="btn btn-ghost btn-md"
              disabled={busy}
              onClick={closeDialog}
            >
              {t('Отмена')}
            </button>
            <button className="btn btn-primary btn-md" disabled={busy || !valid}>
              <Check size={17} /> {busy ? t('Проверяем…') : t('Подтвердить посещение')}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function OverviewView({
  section,
  loadedAt,
  festive,
  monthBonus,
  overview,
  balance,
  personalDataLoading,
  balanceError,
  busy,
  onRetryPersonalData,
  onOpenTraining,
  onOpen,
  onOpenLesson,
}: {
  section: 'home' | 'training'
  loadedAt: number
  /** In the New Year season the first course shows its progress as a garland. */
  festive: boolean
  monthBonus: React.ReactNode
  overview: Overview | null
  balance: PersonalBalance | null
  personalDataLoading: boolean
  balanceError: string
  busy: boolean
  onRetryPersonalData: () => void | Promise<void>
  onOpenTraining: () => void
  onOpen: (assignment: Assignment) => void
  onOpenLesson: (assignment: Assignment, lessonId: string) => void
}) {
  const t = useLearnerT()
  const [trainingFilter, setTrainingFilter] = useState<'active' | 'history'>('active')
  const availableNow = (assignment: Assignment) =>
    !['completed', 'cancelled', 'paused', 'planned'].includes(assignment.status) &&
    (assignment.status !== 'scheduled' || !!assignment.startsAt) &&
    (!assignment.startsAt || new Date(assignment.startsAt).getTime() <= loadedAt)
  const assignments = (overview?.assignments ?? [])
    .filter((assignment) => assignment.status !== 'cancelled')
    .sort((left, right) => compareCourses(left, right, loadedAt))
  const activeAssignments = assignments.filter((assignment) => assignment.status !== 'completed')
  const completedAssignments = assignments.filter((assignment) => assignment.status === 'completed')
  const visibleAssignments =
    section === 'training'
      ? trainingFilter === 'history'
        ? completedAssignments
        : activeAssignments
      : assignments.filter(
          (assignment) => assignment.status !== 'completed' && availableNow(assignment),
        )

  return (
    <section
      className={
        section === 'home'
          ? 'flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-x-6 xl:grid-cols-[minmax(0,1fr)_340px]'
          : undefined
      }
    >
      {section === 'home' && (
        // On a phone the courses go first: the balance is 0 until the launch and pushed them off the screen (INK-681).
        <aside className="order-2 mt-6 lg:sticky lg:top-6 lg:order-none lg:col-start-2 lg:row-start-1 lg:mt-0">
          <BalanceOverview
            balance={balance}
            loading={personalDataLoading}
            balanceError={balanceError}
            onRetry={onRetryPersonalData}
          >
            {monthBonus}
          </BalanceOverview>
        </aside>
      )}

      <div className="min-w-0 lg:col-start-1 lg:row-start-1">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight text-ink-900">
              {section === 'home' ? t('Ваши курсы') : t('Все доступные курсы')}
            </h2>
            <p className="mt-1 text-sm text-ink-500">
              {section === 'home'
                ? t('Пройдите их по порядку: прогресс сохраняется сам')
                : t('Ваши назначенные и завершённые курсы')}
            </p>
          </div>
          {section === 'home' ? (
            <button
              type="button"
              className="btn btn-ghost btn-md -mr-2 shrink-0 text-brand-green-700"
              onClick={onOpenTraining}
            >
              {t('Все курсы')} <ChevronRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <span className="shrink-0 text-sm font-semibold text-ink-400">
              {t('{count} курсов', { count: assignments.length })}
            </span>
          )}
        </div>

        {section === 'training' && (
          <div
            className="mb-5 inline-flex max-w-full rounded-xl bg-white p-1 shadow-card"
            role="group"
            aria-label={t('Список курсов')}
          >
            {(
              [
                ['active', t('Мои курсы'), activeAssignments.length],
                ['history', t('История обучения'), completedAssignments.length],
              ] as const
            ).map(([filter, label, count]) => (
              <button
                key={filter}
                type="button"
                aria-pressed={trainingFilter === filter}
                className={`min-h-11 rounded-lg px-4 text-sm font-semibold transition ${trainingFilter === filter ? 'bg-brand-green-50 text-brand-green-800' : 'text-ink-500 hover:text-ink-900'}`}
                onClick={() => setTrainingFilter(filter)}
              >
                {label} <span className="ml-1 tabular-nums text-ink-400">{count}</span>
              </button>
            ))}
          </div>
        )}

        {visibleAssignments.length === 0 ? (
          <div className="rounded-[20px] bg-white px-5 py-8 shadow-card sm:px-8">
            <BookOpen className="text-ink-300" size={28} aria-hidden="true" />
            <p className="mt-3 font-bold text-ink-900">
              {section === 'home'
                ? t('Сейчас нет курсов к прохождению')
                : trainingFilter === 'history'
                  ? t('Завершённых курсов пока нет')
                  : t('Новых курсов пока нет')}
            </p>
            <p className="mt-1 max-w-md text-sm leading-6 text-ink-500">
              {section === 'training' && trainingFilter === 'history'
                ? t('Пройденные курсы и сертификаты появятся здесь.')
                : t('Когда вам назначат курс, он появится здесь. Прогресс сохраняется сам.')}
            </p>
            {section === 'training' &&
              trainingFilter === 'active' &&
              completedAssignments.length > 0 && (
                <button
                  type="button"
                  className="btn btn-outline btn-md mt-5"
                  onClick={() => setTrainingFilter('history')}
                >
                  {t('Открыть историю обучения')}
                </button>
              )}
          </div>
        ) : (
          <div
            className={
              section === 'home'
                ? 'grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2'
                : 'grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 2xl:grid-cols-3'
            }
          >
            {visibleAssignments.map((assignment, index) => {
              const lessons = assignment.stages.flatMap((stage) => stage.course?.lessons ?? [])
              const resultScore = assignment.score ?? assignment.certificate?.score
              const completed = assignment.status === 'completed'
              const featured = section === 'home' && index === 0 && !completed
              const daysLeft = completed ? null : daysToDeadline(assignment, loadedAt)
              const firstLesson = assignment.stages
                .filter((stage) => stage.status !== 'locked')
                .flatMap((stage) =>
                  [...(stage.course?.lessons ?? [])].sort(
                    (a, b) => (a.order ?? 0) - (b.order ?? 0),
                  ),
                )
                .find((lesson) => !lessonCompleted(lesson))
              return (
                <article
                  key={assignment.id}
                  // Tapping the course opens its page; the button below still goes straight to the next lesson
                  // (29.11.2026: «Когда я нажимаю на курс… почему он не открывается?»).
                  className={`learner-course-card flex min-w-0 cursor-pointer flex-col rounded-[20px] bg-white p-4 shadow-card sm:p-5 ${featured ? 'sm:col-span-2 sm:p-6' : ''}`}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('button, a')) return
                    onOpen(assignment)
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3
                      className={`line-clamp-3 font-bold text-ink-900 ${featured ? 'text-xl leading-7 sm:text-2xl sm:leading-8' : 'text-base leading-6 sm:text-[17px]'}`}
                    >
                      <button
                        type="button"
                        className="text-left hover:text-brand-green-700"
                        onClick={() => onOpen(assignment)}
                      >
                        {assignment.programName}
                      </button>
                    </h3>
                    {assignment.required && !completed && (
                      <span className="shrink-0 rounded-lg bg-paper px-2 py-1 text-xs font-semibold text-ink-500">
                        {t('Обязательно')}
                      </span>
                    )}
                  </div>
                  {featured && festive && lessons.length > 0 && (
                    <div className="mt-4">
                      <LessonGarland
                        done={lessonGroupsDone(lessons, lessonCompleted)}
                        total={lessonGroups(lessons).total}
                      />
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-3">
                    <div
                      className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-brand-green-500"
                        style={{ width: `${Math.max(0, Math.min(100, assignment.progressPct))}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-500">
                      {lessons.length > 0
                        ? t('{done} из {total} уроков', {
                            done: lessonGroupsDone(lessons, lessonCompleted),
                            total: lessonGroups(lessons).total,
                          })
                        : `${assignment.progressPct}%`}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[13px] text-ink-500">
                    {completed ? (
                      <>
                        {resultScore != null && (
                          <span className="font-semibold text-brand-green-700">
                            {t('Результат: {score}%', { score: resultScore })}
                          </span>
                        )}
                        {assignment.completedAt && (
                          <span>
                            {t('Завершено {date}', { date: formatDate(assignment.completedAt) })}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold text-ink-700">
                          {statusText(assignment.status)}
                        </span>
                        {assignment.dueAt && (
                          <span className="flex items-center gap-1 font-semibold text-red-700">
                            <CalendarDays size={13} aria-hidden="true" />{' '}
                            {t('Пройти до {date}', { date: formatDate(assignment.dueAt) })}
                          </span>
                        )}
                        {daysLeft !== null && daysLeft <= 14 && (
                          <span className="font-semibold text-red-700">
                            {daysLeft === 0
                              ? t('Сегодня последний день')
                              : t('Осталось дней: {count}', { count: daysLeft })}
                          </span>
                        )}
                        {availableNow(assignment) && firstLesson && (
                          <span className="min-w-0 truncate">
                            {t('Дальше: {title}', { title: firstLesson.title })}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    className={`btn btn-md mt-4 w-full ${index === 0 && !completed ? 'btn-primary' : 'btn-outline'}`}
                    disabled={busy}
                    onClick={() =>
                      availableNow(assignment) && firstLesson
                        ? onOpenLesson(assignment, firstLesson.id)
                        : onOpen(assignment)
                    }
                  >
                    <PlayCircle size={18} aria-hidden="true" />{' '}
                    {completed
                      ? t('Повторить материалы')
                      : !availableNow(assignment)
                        ? t('Открыть курс')
                        : assignment.startedAt ||
                            assignment.progressPct > 0 ||
                            assignment.status === 'in_progress'
                          ? t('Продолжить обучение')
                          : t('Начать курс')}
                  </button>
                  {completed && assignment.certificate?.pdfUrl && (
                    <a
                      className="btn btn-ghost btn-md mt-2 w-full text-brand-green-700"
                      href={assignment.certificate.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Award size={18} aria-hidden="true" /> {t('Скачать сертификат')}
                    </a>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

function BalanceOverview({
  balance,
  loading,
  balanceError,
  onRetry,
  children,
}: {
  balance: PersonalBalance | null
  loading: boolean
  balanceError: string
  onRetry: () => void | Promise<void>
  children?: React.ReactNode
}) {
  const t = useLearnerT()
  return (
    <section className="learner-metrics mb-6" aria-label={t('Баланс')}>
      <article className="learner-balance-card rounded-[20px] bg-white p-5 shadow-card">
        <div id="balance-heading" className="text-sm font-semibold text-ink-500">
          {t('Личный баланс')}
        </div>
        {loading ? (
          <div className="mt-2" role="status">
            <span className="sr-only">{t('Загружаем…')}</span>
            <div className="learner-skeleton h-9 w-40" aria-hidden="true" />
          </div>
        ) : balance ? (
          <div
            className={`mt-1 text-[32px] font-bold leading-tight tracking-tight tabular-nums ${balance.preLaunch ? 'text-ink-400' : 'text-ink-900'}`}
          >
            {formatKzt(balance.balanceKzt)}
          </div>
        ) : (
          <PersonalDataError
            message={balanceError || t('Баланс временно недоступен')}
            onRetry={onRetry}
          />
        )}
        {children}
        {balance?.preLaunch ? <PreLaunchNote className="mt-4 w-full" /> : null}
      </article>
    </section>
  )
}

function TopProductsBlock({ tokens, lifecycle }: { tokens: Tokens; lifecycle: TokenLifecycle }) {
  const t = useLearnerT()
  const [state, setState] = useState<{
    data: TopProductsPage | null
    error: string
    loading: boolean
  }>({
    data: null,
    error: '',
    loading: true,
  })
  useEffect(() => {
    let alive = true
    requestPersonalData<TopProductsPage>('/api/mobile/me/top-products?days=30', tokens, lifecycle)
      .then((data) => alive && setState({ data, error: '', loading: false }))
      .catch(
        (error) => alive && setState({ data: null, error: messageFrom(error), loading: false }),
      )
    return () => {
      alive = false
    }
  }, [tokens, lifecycle])

  if (state.loading)
    return (
      <div className="flex items-center gap-2 py-4 text-sm font-bold text-ink-500">
        <Loader2 className="animate-spin" size={18} /> {t('Загружаем ваши продажи…')}
      </div>
    )
  if (state.error || !state.data) return null
  if (state.data.items.length === 0)
    return (
      <p className="rounded-xl bg-paper-hover p-4 text-sm text-ink-500">
        {t(
          'Когда вы будете продавать через кассу с ePharm, здесь появятся ваши частые товары и что к ним предложить.',
        )}
      </p>
    )
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {state.data.items.map((item) => (
        <article key={item.productId} className="rounded-2xl border border-ink-100 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <h4 className="min-w-0 text-[15px] font-bold leading-5 text-ink-900">{item.name}</h4>
            <span className="shrink-0 rounded-full bg-paper-hover px-2 py-0.5 text-[11px] font-bold text-ink-500">
              {t('в {count} чеках', { count: item.receipts })}
            </span>
          </div>
          {item.offers.length === 0 ? (
            <p className="mt-2 text-xs text-ink-400">{t('Подсказок к этому товару пока нет')}</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {item.offers.map((offer) => (
                <li key={offer.ruleId} className="rounded-xl bg-brand-green-50 p-3">
                  <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-brand-green-700">
                    {offer.type === 'substitution'
                      ? t('Предложите вместо')
                      : t('Предложите вместе')}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-ink-900">{offer.product.name}</div>
                  {offer.script && (
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs font-bold text-brand-green-700">
                        {t('Как сказать покупателю')}
                      </summary>
                      <p className="mt-1 text-sm leading-6 text-ink-700">{offer.script}</p>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}
    </div>
  )
}

function RecommendationsView({
  recommendations,
  loading,
  error,
  onRetry,
  tokens,
  lifecycle,
}: {
  recommendations: PersonalRecommendationsPage | null
  loading: boolean
  error: string
  onRetry: () => void | Promise<void>
  tokens: Tokens
  lifecycle: TokenLifecycle
}) {
  const t = useLearnerT()
  return (
    <section className="rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <div className="border-b border-ink-100 pb-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink-900">
          <Sparkles size={20} className="text-brand-green-600" /> {t('Что предлагать покупателю')}
        </h2>
        <p className="mt-1 text-sm leading-6 text-ink-500">
          {t(
            'Касса подсказывает это во время продажи. Выучите заранее и советуйте сами, ещё до подсказки.',
          )}
        </p>
      </div>

      <h3 className="mt-5 text-base font-bold text-ink-900">{t('Вы чаще всего продаёте')}</h3>
      <p className="mb-3 mt-0.5 text-xs text-ink-500">{t('По вашим чекам за 30 дней')}</p>
      <TopProductsBlock tokens={tokens} lifecycle={lifecycle} />

      <div className="mt-7 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink-900">{t('Все подсказки кассы')}</h3>
          <p className="mt-0.5 text-xs text-ink-500">{t('Какой товар предложить к какому')}</p>
        </div>
        {recommendations && (
          <span className="chip chip-green">
            {t('{count} групп', { count: recommendations.total })}
          </span>
        )}
      </div>

      {loading ? (
        <div className="flex min-h-40 items-center justify-center gap-2 text-sm font-bold text-ink-500">
          <Loader2 className="animate-spin" size={18} /> {t('Загружаем рекомендации…')}
        </div>
      ) : error ? (
        <div className="py-6">
          <PersonalDataError message={error} onRetry={onRetry} />
        </div>
      ) : recommendations?.items.length ? (
        <div className="mt-5 space-y-4">
          {recommendations.items.map((recommendation, index) => (
            <RecommendationCard
              key={`${recommendation.campaign?.id ?? 'legacy'}-${recommendation.trigger.kind}-${index}`}
              recommendation={recommendation}
            />
          ))}
        </div>
      ) : (
        <div className="flex min-h-40 flex-col items-center justify-center rounded-xl bg-paper-hover px-5 py-8 text-center">
          <Sparkles className="text-ink-300" size={30} />
          <p className="mt-3 text-sm font-bold text-ink-600">
            {t('Активных рекомендаций сейчас нет.')}
          </p>
        </div>
      )}

      <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-ink-400">
        <ShieldCheck className="mt-0.5 shrink-0" size={15} />
        {t(
          'Справочная информация: рекомендации не подтверждают наличие товара и не заменяют медицинское решение.',
        )}
      </p>
    </section>
  )
}

function PersonalDataError({
  message,
  onRetry,
  inverted = false,
}: {
  message: string
  onRetry: () => void | Promise<void>
  inverted?: boolean
}) {
  const t = useLearnerT()
  return (
    <div className="mt-4" role="status">
      <p className={`text-sm font-bold ${inverted ? 'text-white' : 'text-accent-danger'}`}>
        {message}
      </p>
      <button
        type="button"
        className={`btn btn-md mt-3 ${inverted ? 'border border-white/30 text-white hover:bg-white/10' : 'btn-outline'}`}
        onClick={() => void onRetry()}
      >
        <RefreshCw size={15} aria-hidden="true" /> {t('Повторить')}
      </button>
    </div>
  )
}

function RecommendationCard({ recommendation }: { recommendation: PersonalRecommendation }) {
  const t = useLearnerT()
  const triggerLabel =
    recommendation.trigger.label ||
    recommendation.triggerProducts
      .map((product) => product.name)
      .filter(Boolean)
      .join(', ') ||
    t('Условие рекомендации')
  const conditions = recommendation.trigger.conditions ?? []
  const factorLabels: Partial<Record<RecommendationTrigger['kind'], string>> = {
    product: t('Товар'),
    acc_group: t('Группа АСС'),
    acc_subgroup: t('Подгруппа АСС'),
    acc_mnn: t('МНН АСС'),
  }
  const typeLabel = recommendation.type === 'substitution' ? t('Замена') : t('Допродажа')
  return (
    <section className="overflow-hidden rounded-xl border border-ink-100 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 bg-paper-hover px-4 py-3">
        <div className="min-w-0">
          <div className="text-sm font-bold text-ink-900">
            {recommendation.campaign?.title || t('Активная рекомендация')}
          </div>
          <div className="mt-1 break-words text-xs text-ink-500">
            <span className="font-bold text-ink-600">{t('Триггер')}:</span>{' '}
            {conditions.length > 0 && factorLabels[recommendation.trigger.kind]
              ? `${factorLabels[recommendation.trigger.kind]}: `
              : ''}
            {triggerLabel}
            {conditions.length > 0 && (
              <>
                <ul className="mt-1 space-y-1">
                  {conditions.map((condition) => (
                    <li key={condition.kind}>
                      {t('И')} {factorLabels[condition.kind] ?? condition.kind}:{' '}
                      {condition.label || condition.value}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px]">
                  {t('Все условия должны совпасть у одного сканируемого товара.')}
                </p>
              </>
            )}
          </div>
        </div>
        <span className="rounded-full bg-brand-green-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-brand-green-700">
          {typeLabel}
        </span>
      </div>
      <div className="grid gap-3 p-3 md:grid-cols-2">
        {recommendation.offers.map((offer) => (
          <article key={offer.ruleId} className="rounded-xl border border-ink-100 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-bold leading-5 text-ink-900">{offer.product.name}</h4>
                {[offer.product.brand, offer.product.mnn, offer.product.volume].filter(Boolean)
                  .length > 0 && (
                  <p className="mt-1 text-xs leading-5 text-ink-500">
                    {[offer.product.brand, offer.product.mnn, offer.product.volume]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
              <Pill className="shrink-0 text-brand-green-600" size={20} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
              {offer.product.catalogPriceKzt > 0 && (
                <span className="rounded-lg bg-paper-hover px-2.5 py-1.5 text-ink-700">
                  {t('Справочная цена')}: {formatKzt(offer.product.catalogPriceKzt)}
                </span>
              )}
              {offer.bonusKzt > 0 && (
                <span className="rounded-lg bg-brand-green-100 px-2.5 py-1.5 text-brand-green-700">
                  {t('Бонус')}: {formatKzt(offer.bonusKzt)}
                </span>
              )}
            </div>
            {offer.script && (
              <p className="mt-3 rounded-lg bg-brand-green-50 px-3 py-2 text-xs font-semibold leading-5 text-ink-700">
                {offer.script}
              </p>
            )}
            {offer.advantages.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {offer.advantages.map((advantage, index) => (
                  <li
                    key={`${offer.ruleId}-${index}`}
                    className="flex items-start gap-2 text-xs leading-5 text-ink-600"
                  >
                    <Check className="mt-0.5 shrink-0 text-brand-green-600" size={14} /> {advantage}
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}

function CertificatesView({
  certificates,
  onOpenTraining,
}: {
  certificates: Certificate[]
  onOpenTraining: () => void
}) {
  const t = useLearnerT()
  return certificates.length === 0 ? (
    <div className="rounded-[20px] bg-white px-5 py-8 shadow-card sm:px-8">
      <Award className="text-ink-300" size={28} aria-hidden="true" />
      <p className="mt-3 text-base font-bold text-ink-900">{t('Сертификатов пока нет')}</p>
      <p className="mt-1 max-w-sm text-sm leading-6 text-ink-500">
        {t('Они появятся здесь после завершения курса.')}
      </p>
      <button type="button" className="btn btn-primary btn-md mt-5" onClick={onOpenTraining}>
        {t('Перейти к обучению')} <ChevronRight size={16} aria-hidden="true" />
      </button>
    </div>
  ) : (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      {certificates.map((certificate) => (
        <CertificateCard key={certificate.id} certificate={certificate} />
      ))}
    </div>
  )
}

export function PromotionShowcase({ promotions }: { promotions: Promotion[] }) {
  const t = useLearnerT()
  const [selectedPromotion, setSelectedPromotion] = useState<Promotion | null>(null)
  if (!promotions.length) return null

  return (
    <section className="mb-8">
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink-900">
            <PackageSearch size={21} /> {t('Препараты и бонусы')}
          </h2>
          <p className="mt-1 text-sm text-ink-500">{t('Актуальные предложения и бонусы ePharm')}</p>
        </div>
        <span className="chip chip-green shrink-0">
          {t('{count} предложений', { count: promotions.length })}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {promotions.map((promotion) => (
          <PromotionCard
            key={promotion.id}
            promotion={promotion}
            onOpen={() => setSelectedPromotion(promotion)}
          />
        ))}
      </div>
      {selectedPromotion && (
        <PromotionDialog promotion={selectedPromotion} onClose={() => setSelectedPromotion(null)} />
      )}
    </section>
  )
}

export function TrainingEmptyState({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode
  title: string
  body: string
}) {
  return (
    <div className="rounded-3xl border border-dashed border-brand-green-200 bg-gradient-to-br from-white to-brand-green-50 p-9 text-center shadow-card">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-white text-brand-green-600 shadow-card">
        {icon}
      </span>
      <h3 className="mt-4 text-lg font-bold text-ink-900">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-500">{body}</p>
    </div>
  )
}

function PromotionCard({ promotion, onOpen }: { promotion: Promotion; onOpen: () => void }) {
  const t = useLearnerT()
  const maxBonus = Math.max(0, ...promotion.tiers.map((tier) => tier.bonus))
  const prices = promotion.tiers.map((tier) => tier.price).filter((price) => price > 0)
  const minPrice = prices.length ? Math.min(...prices) : null
  const image = proxyMedia(promotion.imageUrl)

  return (
    <button
      className="group overflow-hidden rounded-2xl bg-white text-left shadow-card transition hover:-translate-y-0.5 hover:shadow-fab"
      onClick={onOpen}
      aria-label={t('Открыть препарат {name}', { name: promotion.name })}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-brand-green-50">
        {image ? (
          <img
            className="h-full w-full object-contain p-3 transition duration-300 group-hover:scale-105"
            src={image}
            alt=""
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-4xl font-bold text-brand-green-600">
            {promotion.name.slice(0, 1).toUpperCase()}
          </div>
        )}
        {promotion.rxOtc && (
          <span
            className={`absolute left-2 top-2 rounded-lg px-2 py-1 text-[10px] font-bold ${promotion.rxOtc.toLowerCase() === 'rx' ? 'bg-surface-danger text-accent-danger' : 'bg-white/90 text-brand-green-700'}`}
          >
            {promotion.rxOtc.toUpperCase()}
          </span>
        )}
        {maxBonus > 0 && (
          <span className="absolute bottom-2 right-2 rounded-lg bg-brand-green-700 px-2 py-1 text-[10px] font-bold text-white">
            +{formatKzt(maxBonus)}
          </span>
        )}
      </div>
      <div className="p-3.5">
        <h3 className="line-clamp-2 min-h-10 text-sm font-bold leading-5 text-ink-900 group-hover:text-brand-green-700">
          {promotion.name}
        </h3>
        <p className="mt-1 truncate text-xs font-semibold text-ink-400">
          {promotion.brand || promotion.category || 'ePharm'}
        </p>
        <div className="mt-3 text-sm font-bold text-brand-green-700">
          {maxBonus > 0
            ? t('Бонус {value}', { value: formatKzt(maxBonus) })
            : minPrice
              ? t('от {value}', { value: formatKzt(minPrice) })
              : t('Подробнее')}
        </div>
      </div>
    </button>
  )
}

function PromotionDialog({ promotion, onClose }: { promotion: Promotion; onClose: () => void }) {
  const t = useLearnerT()
  const image = proxyMedia(promotion.imageUrl)
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/55 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose()
      }}
    >
      <section
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-fab"
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-title"
      >
        <div className="sticky top-0 z-10 flex justify-end bg-white/90 p-3 backdrop-blur">
          <button
            className="btn btn-ghost h-10 w-10 rounded-full p-0"
            onClick={onClose}
            aria-label={t('Закрыть карточку препарата')}
          >
            <X size={20} />
          </button>
        </div>
        <div className="grid gap-6 px-5 pb-6 sm:grid-cols-[240px_1fr] sm:px-7 sm:pb-8">
          <div className="aspect-square overflow-hidden rounded-2xl bg-brand-green-50">
            {image ? (
              <img className="h-full w-full object-contain p-5" src={image} alt={promotion.name} />
            ) : (
              <div className="flex h-full items-center justify-center text-6xl font-bold text-brand-green-600">
                {promotion.name.slice(0, 1).toUpperCase()}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              {promotion.rxOtc && (
                <span className="chip chip-green">{promotion.rxOtc.toUpperCase()}</span>
              )}
              {promotion.category && <span className="chip chip-ink">{promotion.category}</span>}
            </div>
            <h2 id="promotion-title" className="mt-3 text-2xl font-bold leading-tight text-ink-900">
              {promotion.name}
            </h2>
            {promotion.brand && (
              <p className="mt-2 font-bold text-brand-green-700">{promotion.brand}</p>
            )}
            {promotion.mnn && (
              <p className="mt-3 text-sm leading-6 text-ink-500">
                <strong className="text-ink-700">{t('МНН')}:</strong> {promotion.mnn}
              </p>
            )}
            {promotion.overrideDescription && (
              <p className="mt-3 text-sm leading-6 text-ink-600">{promotion.overrideDescription}</p>
            )}
            <div className="mt-4 rounded-xl bg-paper-hover p-4 text-sm text-ink-500">
              <div className="font-bold text-ink-700">{promotionPeriod(promotion)}</div>
              {promotion.barcode && (
                <div className="mt-1">
                  {t('Штрихкод')}:{' '}
                  <span className="font-mono text-ink-700">{promotion.barcode}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        {promotion.tiers.length > 0 && (
          <div className="border-t border-ink-100 px-5 py-6 sm:px-7">
            <h3 className="flex items-center gap-2 font-bold text-ink-900">
              <Gift size={19} /> {t('Цены и бонусы')}
            </h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {promotion.tiers.map((tier, index) => (
                <div key={`${tier.minQty}-${index}`} className="rounded-2xl bg-brand-green-50 p-4">
                  <div className="text-lg font-bold text-brand-green-700">
                    {formatKzt(tier.price)}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-ink-500">
                    {t('от {count} шт.', { count: tier.minQty })}
                  </div>
                  {tier.bonus > 0 && (
                    <div className="mt-3 rounded-lg bg-brand-green-700 px-3 py-2 text-center text-xs font-bold text-white">
                      {t('Бонус {value}', { value: formatKzt(tier.bonus) })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

export function Stat({
  value,
  label,
  danger = false,
}: {
  value: number
  label: string
  danger?: boolean
}) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-card">
      <div
        className={`text-2xl font-bold ${danger && value ? 'text-accent-danger' : 'text-ink-900'}`}
      >
        {value}
      </div>
      <div className="mt-1 text-xs font-semibold text-ink-400">{label}</div>
    </div>
  )
}

function AssignmentView({
  assignment,
  busy,
  availableEvents,
  eventsLoading,
  onBack,
  onStart,
  onSelectEvent,
  onCheckIn,
  onOpenLesson,
  onComplete,
}: {
  assignment: Assignment
  busy: boolean
  availableEvents: TrainingEvent[]
  eventsLoading: boolean
  onBack: () => void
  onStart: () => void | Promise<void>
  onSelectEvent: (event: TrainingEvent) => void | Promise<void>
  onCheckIn: () => void
  onOpenLesson: (lessonId: string) => void
  onComplete: (stage: Stage) => Promise<void>
}) {
  const t = useLearnerT()
  const completed = assignment.status === 'completed'
  const cancelled = assignment.status === 'cancelled'
  const startsLater = assignment.status === 'scheduled' || assignment.status === 'planned'
  const canStart = !completed && !cancelled && !assignment.startedAt && !startsLater
  const courseLessons = assignment.stages
    .filter((stage) => stage.status !== 'locked')
    .flatMap((stage) =>
      [...(stage.course?.lessons ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    )
  const doneLessons = courseLessons.filter(lessonCompleted).length
  const nextLesson = completed
    ? undefined
    : courseLessons.find((lesson) => !lessonCompleted(lesson))
  const handoutCourse = assignment.stages.find((stage) => stage.course?.handoutUrl)?.course
  const handout = handoutCourse?.handoutUrl
    ? { url: handoutCourse.handoutUrl, title: handoutCourse.handoutTitle }
    : null
  const openNext = async () => {
    if (!nextLesson) return
    if (canStart) await onStart()
    onOpenLesson(nextLesson.id)
  }
  return (
    <div className="mx-auto max-w-4xl">
      <button className="btn btn-ghost btn-md mb-3 -ml-2" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> {t('Обучение')}
      </button>
      <section className="rounded-[20px] bg-white p-5 shadow-card sm:p-7">
        <h1 className="mb-3 text-2xl font-bold leading-8 tracking-tight text-ink-900 sm:text-[30px] sm:leading-10">
          {assignment.programName}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip chip-ink">{statusText(assignment.status)}</span>
          {assignment.required && <span className="chip chip-ink">{t('Обязательно')}</span>}
          {assignment.priority === 'high' && (
            <span className="chip chip-red">{t('Высокий приоритет')}</span>
          )}
          {assignment.priority === 'critical' && (
            <span className="chip chip-red">{t('Критический приоритет')}</span>
          )}
        </div>
        {handout && (
          // The producer's deck right at the top of the course (29.11.2026: «чтобы её можно было где-то скачать сверху»).
          <a
            className="mt-4 flex min-h-14 items-center gap-3 rounded-xl bg-paper px-4 py-3 text-left transition-colors hover:bg-brand-green-50"
            href={handout.url}
            download
          >
            <Download className="shrink-0 text-brand-green-700" size={20} aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-5 text-ink-900">
                {handout.title || t('Презентация курса')}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-ink-500">
                {/\.pdf$/i.test(handout.url) ? t('Скачать PDF') : t('Скачать')}
              </span>
            </span>
          </a>
        )}
        {assignment.programShortDescription && (
          <p className="mt-4 max-w-3xl text-sm leading-6 text-ink-600">
            {assignment.programShortDescription}
          </p>
        )}
        <div className="mt-5 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-paper">
            <div
              className="h-full rounded-full bg-brand-green-600 transition-[width]"
              style={{ width: `${assignment.progressPct}%` }}
            />
          </div>
          <strong className="shrink-0 text-sm font-semibold tabular-nums text-ink-700">
            {courseLessons.length > 0
              ? t('{done} из {total} уроков', {
                  done: lessonGroupsDone(courseLessons, lessonCompleted),
                  total: lessonGroups(courseLessons).total,
                })
              : `${assignment.progressPct}%`}
          </strong>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-medium text-ink-500">
          {assignment.dueAt && (
            <span
              className={
                assignment.status === 'completed'
                  ? 'flex items-center gap-1.5'
                  : 'flex items-center gap-1.5 font-semibold text-red-700'
              }
            >
              <Clock3 size={14} />{' '}
              {assignment.status === 'completed'
                ? t('Срок: {date}', { date: formatDate(assignment.dueAt) })
                : t('Пройти до {date}', { date: formatDate(assignment.dueAt) })}
            </span>
          )}
          {(assignment.pharmacyName || assignment.city) && (
            <span className="flex items-center gap-1.5">
              <MapPin size={14} />{' '}
              {[assignment.pharmacyName, assignment.city].filter(Boolean).join(' • ')}
            </span>
          )}
          {assignment.score != null && (
            <span className="flex items-center gap-1.5">
              <Award size={14} /> {t('Результат: {score}%', { score: assignment.score })}
            </span>
          )}
        </div>
        {nextLesson ? (
          <button
            // A long lesson name wraps under «Продолжить» instead of running out of the button (29.11.2026).
            className="btn btn-primary btn-lg mt-6 h-auto min-h-[52px] w-full whitespace-normal py-2.5 sm:w-auto sm:max-w-xl"
            disabled={busy}
            onClick={() => void openNext()}
          >
            {busy ? (
              <Loader2 className="shrink-0 animate-spin" size={18} aria-hidden="true" />
            ) : (
              <PlayCircle className="shrink-0" size={18} aria-hidden="true" />
            )}{' '}
            {busy ? (
              t('Запускаем…')
            ) : doneLessons === 0 ? (
              t('Начать курс')
            ) : (
              <span className="flex min-w-0 flex-col items-start text-left leading-tight">
                <span>{t('Продолжить')}</span>
                <span className="mt-0.5 line-clamp-1 text-xs font-semibold opacity-85">
                  {nextLesson.title}
                </span>
              </span>
            )}
          </button>
        ) : (
          canStart && (
            <button
              className="btn btn-primary btn-lg mt-6 w-full sm:w-auto"
              disabled={busy}
              onClick={onStart}
            >
              <PlayCircle size={18} aria-hidden="true" />{' '}
              {busy ? t('Запускаем…') : t('Начать курс')}
            </button>
          )
        )}
        {startsLater && (
          <div className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm font-semibold text-ink-600">
            {t('Программа откроется {date}.', { date: formatDateTime(assignment.startsAt) })}
          </div>
        )}
      </section>

      {assignment.event && (
        <section className="mt-5">
          <EventCard event={assignment.event} />
          {!completed && (
            <button
              className="btn btn-outline btn-md mt-3 w-full"
              disabled={busy}
              onClick={onCheckIn}
            >
              <QrCode size={18} aria-hidden="true" /> {t('Отметить посещение по QR')}
            </button>
          )}
        </section>
      )}

      {!assignment.event && assignment.format !== 'online' && (
        <section className="mt-5 rounded-[20px] bg-white p-5 shadow-card sm:p-6">
          <h2 className="text-lg font-bold text-ink-900">{t('Выберите очное мероприятие')}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-500">
            {t('Выбор синхронизируется с мобильным приложением и закрепляется за программой.')}
          </p>
          {eventsLoading ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2" role="status">
              <span className="sr-only">{t('Загружаем расписание…')}</span>
              {[0, 1].map((row) => (
                <div key={row} className="space-y-2 rounded-xl bg-paper p-4" aria-hidden="true">
                  <div className="learner-skeleton h-4 w-2/3" />
                  <div className="learner-skeleton h-3 w-1/2" />
                  <div className="learner-skeleton mt-3 h-11 w-full rounded-xl" />
                </div>
              ))}
            </div>
          ) : availableEvents.length ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {availableEvents.map((event) => (
                <div key={event.id} className="rounded-xl bg-paper p-4">
                  <div className="font-bold text-ink-900">{event.title}</div>
                  <div className="mt-2 text-sm font-semibold text-ink-500">
                    {formatDateTime(event.startsAt)}
                  </div>
                  <div className="mt-1 text-sm text-ink-500">
                    {[event.city, event.address].filter(Boolean).join(' • ')}
                  </div>
                  <button
                    className="btn btn-outline btn-md mt-4 w-full"
                    disabled={busy || event.occupied >= event.capacity}
                    onClick={() => void onSelectEvent(event)}
                  >
                    {event.occupied >= event.capacity ? t('Мест нет') : t('Выбрать мероприятие')}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-xl bg-paper p-4 text-sm text-ink-500">
              {t('Доступных мероприятий пока нет.')}
            </div>
          )}
        </section>
      )}

      <div className="mt-6 space-y-4">
        {assignment.stages.map((stage) => (
          <StageCard
            key={stage.id}
            stage={stage}
            busy={busy}
            certificateReady={completed}
            certificateUrl={assignment.certificate?.pdfUrl}
            withCertificate={assignment.issuesCertificate !== false}
            programName={assignment.programName}
            onOpenLesson={onOpenLesson}
            onComplete={() => onComplete(stage)}
          />
        ))}
      </div>

      {completed && (
        <section className="mt-6 rounded-[20px] bg-white p-6 shadow-card sm:p-8">
          <div className="flex items-start gap-4">
            <CheckCircle2
              className="mt-0.5 shrink-0 text-brand-green-600"
              size={28}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-ink-900">{t('Программа завершена')}</h2>
              <p className="mt-1 text-sm leading-6 text-ink-500">
                {t('Результат сохранён и синхронизирован с мобильным приложением.')}
              </p>
              <p className="mt-3 flex flex-col gap-0.5 text-base font-semibold text-ink-900 sm:flex-row sm:gap-5">
                {assignment.score != null && (
                  <span>{t('Результат {score}%', { score: assignment.score })}</span>
                )}
                {assignment.reward && (
                  <span className="text-brand-green-700">
                    {t('Начислено {value}', { value: formatKzt(assignment.reward.amount) })}
                  </span>
                )}
              </p>
              {assignment.certificate?.pdfUrl && (
                <a
                  className="btn btn-primary btn-lg mt-5 w-full sm:w-auto"
                  href={assignment.certificate.pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Award size={18} aria-hidden="true" /> {t('Открыть сертификат')}
                </a>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

const titleKey = (value: string) =>
  value
    .toLowerCase()
    .replace(/[«»"'.,:]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

function sameTitle(a: string, b: string) {
  return titleKey(a) === titleKey(b)
}

function StageCard({
  stage,
  busy,
  certificateReady,
  certificateUrl,
  withCertificate,
  programName,
  onOpenLesson,
  onComplete,
}: {
  stage: Stage
  busy: boolean
  certificateReady: boolean
  certificateUrl?: string | null
  withCertificate: boolean
  programName: string
  onOpenLesson: (lessonId: string) => void
  onComplete: () => void | Promise<void>
}) {
  const t = useLearnerT()
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const lessons = useMemo(
    () => [...(stage.course?.lessons ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [stage.course?.lessons],
  )
  const completed = stage.status === 'completed' || stage.progressPct >= 100
  const canCompleteDirectly =
    !completed &&
    lessons.length === 0 &&
    (stage.type === 'material' ||
      (stage.type === 'online_course' && !stage.course && !!stage.contentUrl))

  return (
    <section className="overflow-hidden rounded-[20px] bg-white shadow-card">
      <div className="p-5 pb-2 sm:p-6 sm:pb-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="text-sm font-semibold text-ink-500">
              {lessons.length > 0 ? t('Уроки курса') : t('Этап обучения')}
            </span>
            {/* The page title already names the course; repeat it only when the stage is something else. */}
            {sameTitle(stage.course?.title || stage.title, programName) ? null : (
              <h2 className="mt-1 text-xl font-bold text-ink-900">
                {stage.course?.title || stage.title}
              </h2>
            )}
            {stage.course?.description && (
              <div className="mt-2">
                <p
                  className={`whitespace-pre-line text-sm leading-6 text-ink-500 ${descriptionOpen ? '' : 'line-clamp-3'}`}
                >
                  {stage.course.description}
                </p>
                <button
                  type="button"
                  className="-ml-2 mt-1 min-h-11 rounded-lg px-2 text-sm font-semibold text-brand-green-700 hover:bg-brand-green-50"
                  onClick={() => setDescriptionOpen((open) => !open)}
                >
                  {descriptionOpen ? t('Свернуть') : t('О курсе подробнее')}
                </button>
              </div>
            )}
          </div>
          {completed && (
            <CheckCircle2 className="shrink-0 text-brand-green-600" size={24} aria-hidden="true" />
          )}
        </div>
        {lessons.length > 0 && (
          <div className="mt-2 text-[13px] font-medium text-ink-400">
            {t(lessonCountKey(lessonGroups(lessons).total), {
              count: lessonGroups(lessons).total,
              minutes:
                stage.course?.durationMin ??
                stage.course?.totalDurationMin ??
                lessons.reduce((sum, lesson) => sum + (lesson.durationMin ?? 0), 0),
            })}
          </div>
        )}
      </div>

      {lessons.length > 0 && (
        <div className="p-3 sm:p-5">
          <CoursePath
            lessons={lessons.map((lesson, index) => ({
              ...lesson,
              done: completed || lessonCompleted(lesson),
              locked:
                stage.status === 'locked' ||
                (!completed &&
                  lessons
                    .slice(0, index)
                    .some((previous) => (previous.required ?? true) && !lessonCompleted(previous))),
            }))}
            certificateReady={certificateReady}
            certificateUrl={certificateUrl}
            withCertificate={withCertificate}
            onOpenLesson={onOpenLesson}
          />
        </div>
      )}
      <div className="divide-y divide-ink-100">
        {lessons.length === 0 && stage.contentUrl && (
          <a
            className="flex min-h-14 items-center gap-2 px-5 py-4 font-semibold text-brand-green-700 hover:bg-paper"
            href={stage.contentUrl}
            target="_blank"
            rel="noreferrer"
          >
            <PlayCircle size={20} aria-hidden="true" /> {t('Открыть материал')}
          </a>
        )}
      </div>

      {!completed && lessons.length > 0 && (
        <div className="px-5 pb-5 text-[13px] leading-5 text-ink-400 sm:px-6 sm:pb-6">
          {t(
            'Завершайте обязательные уроки по порядку. Прогресс сохраняется на сервере автоматически: {done} из {total}.',
            {
              done: lessonGroupsDone(lessons, lessonCompleted),
              total: lessonGroups(lessons).total,
            },
          )}
        </div>
      )}

      {canCompleteDirectly && (
        <div className="p-5 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:p-6">
          <p className="mb-3 text-[13px] text-ink-500 sm:mb-0">
            {t('После подтверждения прогресс сохранится в ePharm.')}
          </p>
          <button
            className="btn btn-primary btn-md w-full sm:w-auto"
            disabled={busy}
            onClick={onComplete}
          >
            <Check size={17} aria-hidden="true" /> {t('Завершить этап')}
          </button>
        </div>
      )}
    </section>
  )
}

export function LessonPage({
  assignment,
  lessonId,
  busy,
  tokens,
  lifecycle,
  preview = false,
  reviewer = false,
  onBack,
  onOpenLesson,
  onSaveProgress,
  onSubmitQuiz,
}: {
  assignment: Assignment
  lessonId: string
  busy: boolean
  tokens: Tokens
  lifecycle: TokenLifecycle
  /**
   * The admin's course preview (26.11.2026): the same screen the pharmacist sees, but a look, not a
   * pass. Nothing is saved or sent, no lesson is locked, the video can be wound forward, the text
   * does not wait for its reading time, and a live lesson shows a card instead of the live room.
   */
  preview?: boolean
  /**
   * A course reviewer's card (test accounts, 29.11.2026: «я как админ хочу быстренько проходить курсы»): the
   * pass counts as usual, but the video winds forward and the text does not wait; the server skips the
   * watch-time check for such a card too.
   */
  reviewer?: boolean
  onBack: () => void
  onOpenLesson: (lessonId: string) => void
  onSaveProgress: (
    stage: Stage,
    lesson: Lesson,
    progressPct: number,
    positionSeconds: number,
    refreshOverview?: boolean,
    mediaDurationSeconds?: number,
  ) => Promise<Assignment | null>
  onSubmitQuiz: (
    stage: Stage,
    lesson: Lesson,
    answers: Record<string, number>,
  ) => Promise<QuizSubmissionResult | null>
}) {
  const t = useLearnerT()
  const [viewerAt, setViewerAt] = useState<number | null>(null)
  // In the preview nothing blocks the way on, and the lesson is drawn in a frame of its own.
  const enforced = !preview
  const articleRef = useRef<HTMLElement | null>(null)
  const stage = assignment.stages.find((candidate) =>
    candidate.course?.lessons.some((lesson) => lesson.id === lessonId),
  )
  const lessons = [...(stage?.course?.lessons ?? [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  )
  const index = lessons.findIndex((lesson) => lesson.id === lessonId)
  const lesson = lessons[index]
  const [watchedProgress, setWatchedProgress] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)
  // Per lesson: the text was read to the end, the self-check answered (first reading only).
  const [readerDone, setReaderDone] = useState<Record<string, boolean>>({})
  const [selfCheckDone, setSelfCheckDone] = useState<Record<string, boolean>>({})
  const [liveState, setLiveState] = useState({
    lessonId: lesson?.id ?? lessonId,
    ended: lesson?.liveStatus === 'ended',
  })
  const currentPositions = useRef<Record<string, number>>({})
  const lastSyncedProgress = useRef<Record<string, number>>({})
  const progressInFlight = useRef<Set<string>>(new Set())
  const mediaDurations = useRef<Record<string, number>>({})

  const handleLiveEndedChange = useCallback(
    (ended: boolean) => {
      setLiveState({ lessonId, ended })
    },
    [lessonId],
  )

  useEffect(() => {
    // The preview draws the lesson in a frame: scroll that window, not the admin page behind it.
    scrollToTopOf(articleRef.current)
  }, [lessonId])

  if (!stage || !lesson) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-card">
        <h2 className="text-lg font-bold text-ink-900">{t('Урок не найден')}</h2>
        <button className="btn btn-outline btn-md mt-4" onClick={onBack}>
          {t('Вернуться к курсу')}
        </button>
      </div>
    )
  }

  const currentStage = stage
  const next = lessons[index + 1]
  const allAttachments = lesson.attachments ?? []
  const promotedVideoAttachment = lesson.videoUrl
    ? null
    : (allAttachments.find((attachment) => attachment.kind === 'video') ?? null)
  // Only the lesson's own video plays: the fire-safety course no longer borrows its single clip for
  // the first text lesson, which showed the same video twice (lessons 1 and 10, 25.11.2026).
  const primaryVideoUrl = lesson.videoUrl || promotedVideoAttachment?.mediaUrl || null
  const attachments = promotedVideoAttachment
    ? allAttachments.filter((attachment) => attachment.id !== promotedVideoAttachment.id)
    : allAttachments
  const viewerImages = attachments
    .filter((attachment) => attachment.kind === 'image')
    .map((attachment) => ({ id: attachment.id, src: attachment.mediaUrl, title: attachment.title }))
  const groups = lessonGroups(lessons)
  const read = stage.status === 'completed' || lessonCompleted(lesson)
  const videoLesson = lesson.kind === 'video' || !!primaryVideoUrl
  const quizLesson = lesson.kind === 'quiz' || lesson.kind === 'test'
  const liveLesson = lesson.kind === 'live'
  const liveEnded =
    liveState.lessonId === lesson.id ? liveState.ended : lesson.liveStatus === 'ended'
  const threshold = lessonThreshold(lesson)

  const effectiveProgress = Math.max(watchedProgress[lesson.id] ?? 0, lesson.progressPct ?? 0)
  const selfCheckQuestions: SelfCheckQuestion[] = quizLesson
    ? []
    : (lesson.quizQuestions ?? []).flatMap((question) =>
        typeof question.correctOption === 'number'
          ? [
              {
                id: question.id,
                prompt: question.prompt,
                options: question.options,
                correctOption: question.correctOption,
                explanation: question.explanation,
              },
            ]
          : [],
      )
  // Text and video lessons are read part by part; for a link, a file or a test the text is only an
  // instruction and stays a plain block without a reading pause.
  const readingLesson = !lesson.kind || lesson.kind === 'text' || lesson.kind === 'video'
  // The text under a video is read alongside it and never holds the button: the watched video is
  // enough (29.11.2026: «Как только видео закончено, всё, он может дальше идти»). A reviewer's card
  // waits for no text at all.
  const textGated = readingLesson && !videoLesson && !reviewer && !!lesson.content?.trim()
  const readerFinished = read || !textGated || !!readerDone[lesson.id]
  const selfCheckFinished = read || selfCheckQuestions.length === 0 || !!selfCheckDone[lesson.id]
  const lessonTitles = Object.fromEntries(lessons.map((item) => [item.id, item.title]))
  const scrollToStep = (id: string) =>
    window.requestAnimationFrame(() =>
      documentOf(articleRef.current)
        .getElementById(id)
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }),
    )
  const blockedByPrevious = enforced
    ? lessons
        .slice(0, index)
        .find(
          (previousLesson) => (previousLesson.required ?? true) && !lessonCompleted(previousLesson),
        )
    : undefined

  if (stage.status === 'locked' || (stage.status !== 'completed' && blockedByPrevious)) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-card">
        <Lock className="mx-auto text-ink-300" size={36} />
        <h2 className="mt-3 text-lg font-bold text-ink-900">{t('Урок пока недоступен')}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-500">
          {blockedByPrevious
            ? t('Сначала завершите обязательный урок «{title}».', {
                title: blockedByPrevious.title,
              })
            : t('Сначала завершите предыдущий обязательный этап обучения.')}
        </p>
        <button className="btn btn-outline btn-md mt-5" onClick={onBack}>
          {t('Вернуться к курсу')}
        </button>
      </div>
    )
  }

  async function persistVideoProgress(
    progressPct: number,
    positionSeconds: number,
    mediaDurationSeconds?: number,
  ) {
    if (preview || progressInFlight.current.has(lesson.id) || read) return
    progressInFlight.current.add(lesson.id)
    try {
      const saved = await onSaveProgress(
        currentStage,
        lesson,
        progressPct,
        positionSeconds,
        false,
        mediaDurationSeconds,
      )
      if (saved) {
        lastSyncedProgress.current[lesson.id] = Math.max(
          lastSyncedProgress.current[lesson.id] ?? lesson.progressPct ?? 0,
          progressPct,
        )
      }
    } finally {
      progressInFlight.current.delete(lesson.id)
    }
  }

  function updateVideoProgress(progress: GuardedVideoProgress) {
    if (progress.durationSeconds <= 0) return
    mediaDurations.current[lesson.id] = progress.durationSeconds
    // Progress counts what was actually watched, not where the playhead was dragged to.
    const progressPct = progress.watchedPct
    const positionSeconds = Math.floor(progress.watchedSeconds)
    currentPositions.current[lesson.id] = positionSeconds
    setWatchedProgress((current) => ({
      ...current,
      [lesson.id]: Math.max(current[lesson.id] ?? 0, progressPct),
    }))
    // The video alone must not complete a lesson that also has reading or a self-check (26.11.2026);
    // the watched seconds are saved as they are.
    const saved = videoProgressToSave(progressPct, threshold, readerFinished && selfCheckFinished)
    const lastSynced = Math.max(lastSyncedProgress.current[lesson.id] ?? 0, lesson.progressPct ?? 0)
    if (saved > lastSynced && (saved >= lastSynced + 5 || saved >= threshold - 1)) {
      void persistVideoProgress(saved, positionSeconds, progress.durationSeconds)
    }
  }

  async function finishLesson() {
    if (preview) {
      // Nothing is saved in the preview: it only moves on.
      if (next) onOpenLesson(next.id)
      else onBack()
      return
    }
    if (quizLesson && !read) return
    if (liveLesson && !read && !liveEnded) return
    if (!read) {
      if (videoLesson && effectiveProgress < threshold) return
      setSaving(true)
      const saved = await onSaveProgress(
        currentStage,
        lesson,
        videoLesson ? effectiveProgress : 100,
        Math.max(currentPositions.current[lesson.id] ?? 0, lesson.lastPositionSeconds ?? 0),
        !next,
        mediaDurations.current[lesson.id],
      )
      setSaving(false)
      if (!saved) {
        // The reason is in the banner at the top of the page, far above this button: bring it into view.
        window.requestAnimationFrame(() =>
          document
            .getElementById(PAGE_ERROR_ID)
            ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }),
        )
        return
      }
    }
    if (next) {
      onOpenLesson(next.id)
      return
    }
    onBack()
  }

  return (
    <article ref={articleRef}>
      <button className="btn btn-ghost btn-md mb-3 -ml-2" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" /> {t('К содержанию курса')}
      </button>
      {/* overflow-clip, not hidden: the phone finish bar below stays sticky inside the card. */}
      <div className="learner-lesson-card overflow-clip rounded-[20px] bg-white">
        <header className="learner-lesson-hero p-5 pb-4 sm:p-8 sm:pb-6">
          <div className="text-sm font-semibold text-brand-green-700">
            {t('Урок {current} из {total}', {
              current: groups.numberOf[lesson.id] ?? index + 1,
              total: groups.total,
            })}
            {groups.joined[lesson.id] && ` • ${t('тест урока')}`}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold leading-tight tracking-tight text-ink-900 sm:text-[30px]">
            {lesson.title}
          </h1>
          {lesson.description && (
            <p className="mt-3 max-w-3xl text-sm leading-6 text-ink-500">{lesson.description}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="chip chip-ink">
              <Clock3 size={14} aria-hidden="true" />{' '}
              {t('{minutes} мин', { minutes: lessonMinutes(lesson) })}
            </span>
            {primaryVideoUrl && (
              <span className="chip chip-ink">
                <PlayCircle size={14} aria-hidden="true" /> {t('Видеоурок')}
              </span>
            )}
            {quizLesson && (
              <span className="chip chip-ink">
                <CheckCircle2 size={14} aria-hidden="true" /> {t('Тест')} ·{' '}
                {t('{count} вопросов', { count: lesson.quizQuestions?.length ?? 0 })}
              </span>
            )}
            {liveLesson && (
              <span className="chip chip-ink">
                <Radio size={14} aria-hidden="true" /> {t('Прямой эфир')}
              </span>
            )}
            {attachments.length > 0 && (
              <span className="chip chip-ink">
                <FileText size={14} aria-hidden="true" />{' '}
                {t('{count} материалов', { count: attachments.length })}
              </span>
            )}
          </div>
        </header>

        {primaryVideoUrl && (
          <section className="px-3 pb-2 sm:px-8 sm:pb-4">
            <div className="mx-auto max-w-5xl">
              <div className="overflow-hidden rounded-xl bg-black">
                <GuardedVideo
                  key={`${lesson.id}:${primaryVideoUrl}`}
                  ariaLabel={t('Видео урока')}
                  className="aspect-video max-h-[70vh] w-full bg-black object-contain"
                  src={primaryVideoUrl}
                  resumeAtSeconds={lesson.lastPositionSeconds ?? 0}
                  unrestricted={read || preview || reviewer}
                  onPlay={(progress) => {
                    void persistVideoProgress(
                      Math.max(lastSyncedProgress.current[lesson.id] ?? 0, lesson.progressPct ?? 0),
                      Math.floor(progress.watchedSeconds),
                      progress.durationSeconds,
                    )
                  }}
                  onProgress={updateVideoProgress}
                />
              </div>
              <div className="mt-3 flex items-center gap-3 px-2 text-[13px] font-medium text-ink-500 sm:px-0">
                <span className="shrink-0 tabular-nums">
                  {t('Просмотрено {progress}%', { progress: effectiveProgress })}
                </span>
                <span className="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-paper">
                  <span
                    className="block h-full rounded-full bg-brand-green-500 transition-[width]"
                    style={{ width: `${Math.min(100, effectiveProgress)}%` }}
                  />
                </span>
                <span className="hidden shrink-0 text-ink-400 sm:inline">
                  {t('Для завершения нужно {threshold}%', { threshold })}
                </span>
              </div>
            </div>
          </section>
        )}

        <div className="space-y-8 p-5 sm:p-8">
          {liveLesson &&
            (preview ? (
              <LiveLessonPreview lesson={lesson} />
            ) : (
              <LearnerLiveLesson
                assignmentId={assignment.id}
                stageId={currentStage.id}
                lesson={lesson}
                tokens={tokens}
                lifecycle={lifecycle}
                onEndedChange={handleLiveEndedChange}
              />
            ))}

          {lesson.externalUrl && !liveLesson && (
            <section>
              <h3 className="mb-3 text-base font-bold text-ink-900">{t('Внешний материал')}</h3>
              <a
                className="btn btn-outline btn-md"
                href={lesson.externalUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={17} aria-hidden="true" /> {t('Открыть материал')}
              </a>
            </section>
          )}

          {lesson.content && !readingLesson && (
            <div className="space-y-3">
              {lessonSections(lesson.content).map((section, sectionIndex) => (
                <div key={`${section.title ?? 'intro'}-${sectionIndex}`} className="space-y-3">
                  {section.title && (
                    <h3 className="text-lg font-bold text-ink-900">{section.title}</h3>
                  )}
                  {section.blocks.map((block, blockIndex) => (
                    <LessonBlock key={`${block.kind}-${blockIndex}`} block={block} />
                  ))}
                </div>
              ))}
            </div>
          )}

          {lesson.content && readingLesson && (
            <LessonReader
              key={lesson.id}
              content={lesson.content}
              gated={!read && enforced && textGated}
              // Without a self-check the lesson's own button below finishes it: no second «Готово» here.
              finishLabel={selfCheckQuestions.length > 0 ? t('К самопроверке') : null}
              onFinished={() => {
                setReaderDone((current) => ({ ...current, [lesson.id]: true }))
                // The text finishing by itself must not pull the page away from what the person reads.
                if (selfCheckQuestions.length > 0) scrollToStep(`self-check-${lesson.id}`)
              }}
            />
          )}

          {selfCheckQuestions.length > 0 && readerFinished && (
            <div id={`self-check-${lesson.id}`} className="scroll-mt-24">
              <SelfCheck
                key={lesson.id}
                questions={selfCheckQuestions}
                seed={`${assignment.id}:${lesson.id}`}
                passed={read}
                onPassed={() => {
                  setSelfCheckDone((current) => ({ ...current, [lesson.id]: true }))
                  scrollToStep(`lesson-finish-${lesson.id}`)
                }}
              />
            </div>
          )}

          {quizLesson && (lesson.quizQuestions?.length ?? 0) > 0 && (
            <FinalTest
              key={`${assignment.id}:${lesson.id}`}
              lessonId={lesson.id}
              questions={(lesson.quizQuestions ?? []).map(({ id, prompt, options }) => ({
                id,
                prompt,
                options,
              }))}
              passingScore={lesson.quizPassingScore ?? 80}
              attemptsUsed={lesson.quizAttempts ?? 0}
              bestScore={lesson.quizScore ?? null}
              completed={read}
              lessonTitles={lessonTitles}
              onSubmit={(answers) => onSubmitQuiz(currentStage, lesson, answers)}
              onOpenLesson={onOpenLesson}
              isLessonTest={lesson.kind === 'quiz'}
              backToLesson={
                lesson.kind === 'quiz' && groups.joined[lesson.id] && index > 0
                  ? () => onOpenLesson(lessons[index - 1].id)
                  : null
              }
            />
          )}

          {attachments.length > 0 && (
            <section>
              <h3 className="mb-3 text-base font-bold text-ink-900">
                {t('Дополнительные материалы')}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {attachments.map((attachment) =>
                  attachment.kind === 'image' ? (
                    <button
                      type="button"
                      key={attachment.id}
                      onClick={() =>
                        setViewerAt(viewerImages.findIndex((image) => image.id === attachment.id))
                      }
                      className="overflow-hidden rounded-xl bg-paper text-left transition hover:ring-2 hover:ring-brand-green-200"
                    >
                      <img
                        className="aspect-video w-full object-cover"
                        src={attachment.mediaUrl}
                        alt={attachment.title}
                        loading="lazy"
                      />
                      <div className="flex items-start gap-2 p-3 text-sm font-semibold text-ink-700">
                        <span className="shrink-0 tabular-nums text-ink-400">
                          {viewerImages.findIndex((image) => image.id === attachment.id) + 1}
                        </span>
                        <span className="min-w-0">{attachment.title}</span>
                      </div>
                    </button>
                  ) : attachment.kind === 'video' ? (
                    <div key={attachment.id} className="rounded-xl bg-paper p-3">
                      <video
                        controls
                        preload="metadata"
                        className="aspect-video w-full rounded-lg bg-ink-900"
                        src={attachment.mediaUrl}
                      />
                      <div className="mt-2 text-sm font-semibold text-ink-700">
                        {attachment.title}
                      </div>
                    </div>
                  ) : attachment.kind === 'audio' ? (
                    <div key={attachment.id} className="rounded-xl bg-paper p-4">
                      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink-700">
                        <Headphones size={18} aria-hidden="true" /> {attachment.title}
                      </div>
                      <audio
                        controls
                        preload="metadata"
                        className="w-full"
                        src={attachment.mediaUrl}
                      />
                    </div>
                  ) : (
                    <a
                      key={attachment.id}
                      href={attachment.mediaUrl}
                      target="_blank"
                      rel="noreferrer"
                      download
                      className="flex min-h-14 items-center gap-3 rounded-xl bg-paper p-4 transition hover:bg-brand-green-50"
                    >
                      <FileText className="shrink-0 text-ink-400" size={20} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink-900">
                          {attachment.title}
                        </span>
                        <span className="text-xs text-ink-400">
                          {formatBytes(attachment.sizeBytes)}
                        </span>
                      </span>
                      <Download className="text-ink-400" size={18} aria-hidden="true" />
                    </a>
                  ),
                )}
              </div>
            </section>
          )}

          {!lesson.content &&
            !primaryVideoUrl &&
            !lesson.externalUrl &&
            !quizLesson &&
            !liveLesson &&
            attachments.length === 0 && (
              <div className="rounded-xl bg-paper p-5 text-sm text-ink-500">
                {t('Материалы этого урока пока не добавлены.')}
              </div>
            )}
        </div>

        {/* An unpassed test has its own buttons; a dead «Сначала пройдите тест» below only confused (29.11.2026). */}
        {!(enforced && quizLesson && !read) && (
          <footer
            id={`lesson-finish-${lesson.id}`}
            // On a phone the finish button floats at the bottom of the screen while the lesson is read.
            className="learner-lesson-finish scroll-mt-24 p-4 sm:flex sm:items-center sm:justify-end sm:p-8 sm:pt-2"
          >
            {/* No «Назад» here: «К содержанию курса» at the top already leads back (29.11.2026). */}
            <button
              className="btn btn-primary btn-lg w-full sm:w-auto"
              disabled={
                enforced &&
                (busy ||
                  saving ||
                  (videoLesson && !read && effectiveProgress < threshold) ||
                  (quizLesson && !read) ||
                  (liveLesson && !read && !liveEnded) ||
                  !readerFinished ||
                  !selfCheckFinished)
              }
              onClick={finishLesson}
            >
              <Check size={18} aria-hidden="true" />{' '}
              {enforced && quizLesson && !read
                ? t('Сначала пройдите тест')
                : enforced && liveLesson && !read && !liveEnded
                  ? t('Дождитесь окончания эфира')
                  : enforced && videoLesson && !read && effectiveProgress < threshold
                    ? t('Досмотрите видео')
                    : enforced && !readerFinished
                      ? t('Дочитайте урок')
                      : enforced && !selfCheckFinished
                        ? t('Ответьте на вопросы самопроверки')
                        : next
                          ? read
                            ? t('Следующий урок')
                            : t('Урок изучен, дальше')
                          : t('Завершить курс')}
            </button>
          </footer>
        )}
      </div>
      {viewerAt !== null && viewerAt >= 0 && (
        <ImageViewer
          images={viewerImages}
          startIndex={viewerAt}
          onClose={() => setViewerAt(null)}
        />
      )}
    </article>
  )
}

function LearnerLiveLesson({
  assignmentId,
  stageId,
  lesson,
  tokens,
  lifecycle,
  onEndedChange,
}: {
  assignmentId: string
  stageId: string
  lesson: Lesson
  tokens: Tokens
  lifecycle: TokenLifecycle
  onEndedChange: (ended: boolean) => void
}) {
  const t = useLearnerT()
  const [room, setRoom] = useState<CourseLiveRoomDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [messageKind, setMessageKind] = useState<'comment' | 'question'>('comment')
  const [sending, setSending] = useState(false)
  const base = `/api/mobile/training/assignments/${assignmentId}/stages/${stageId}/lessons/${lesson.id}/live`

  const load = useCallback(async () => {
    try {
      const next = await request<CourseLiveRoomDto>(base, {}, tokens, lifecycle)
      setRoom(next)
      setError('')
      onEndedChange(next.status === 'ended')
    } catch (loadError) {
      setError(messageFrom(loadError))
    } finally {
      setLoading(false)
    }
  }, [base, lifecycle, onEndedChange, tokens])

  useEffect(() => {
    const initial = window.setTimeout(() => void load(), 0)
    const timer = window.setInterval(() => void load(), room?.status === 'live' ? 4_000 : 15_000)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(timer)
    }
  }, [load, room?.status])

  async function perform(path: string, body: unknown) {
    setSending(true)
    try {
      const next = await request<CourseLiveRoomDto>(
        `${base}${path}`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
        tokens,
        lifecycle,
      )
      setRoom(next)
      setError('')
      onEndedChange(next.status === 'ended')
      return true
    } catch (actionError) {
      setError(messageFrom(actionError))
      return false
    } finally {
      setSending(false)
    }
  }

  async function submitMessage() {
    const body = message.trim()
    if (!body) return
    const kind = !room?.chatEnabled && room?.qaEnabled ? 'question' : messageKind
    if (await perform('/messages', { kind, body })) setMessage('')
  }

  if (loading && !room) {
    return (
      <section className="grid min-h-72 place-items-center rounded-2xl bg-[#062e31] text-sm font-bold text-white/70">
        <Loader2 className="mr-2 animate-spin" size={20} /> {t('Подключаемся к эфиру…')}
      </section>
    )
  }
  if (!room) {
    return (
      <section className="rounded-2xl bg-surface-danger p-5 text-sm font-semibold text-accent-danger">
        {error || t('Не удалось открыть прямой эфир')}
      </section>
    )
  }

  const streamUrl = safeLearnerLiveUrl(room.streamUrl)
  const embedUrl = learnerEmbedUrl(streamUrl, room.provider)
  const reactions = [
    ['like', '👍'],
    ['heart', '❤️'],
    ['clap', '👏'],
    ['wow', '🤩'],
    ['question', '❓'],
  ] as const

  return (
    <section
      className="overflow-hidden rounded-[20px] border border-[#d4e7e5] bg-[#f2f8f7]"
      data-testid="learner-live-lesson"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#063f43] px-4 py-3.5 text-white sm:px-5">
        <div className="flex items-center gap-3">
          <span
            className={`grid h-10 w-10 place-items-center rounded-xl ${room.status === 'live' ? 'bg-red-500 shadow-[0_0_0_5px_rgba(239,68,68,.15)]' : 'bg-white/10 text-[#8ce0d8]'}`}
          >
            <Radio size={20} />
          </span>
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.13em] text-white/55">
              {room.status === 'live' && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-300" />
              )}
              {room.status === 'live'
                ? t('Сейчас в эфире')
                : room.status === 'ended'
                  ? t('Эфир завершён')
                  : t('Эфир запланирован')}
            </div>
            <div className="mt-0.5 text-sm font-bold">{formatDateTime(room.startsAt)}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl bg-black/15 px-3 py-2 text-[11px] font-bold text-white/75">
          <UsersRound size={14} /> {t('Участников чата: {count}', { count: room.participantCount })}
        </span>
      </div>

      <div className="relative aspect-video overflow-hidden bg-[#041f22]">
        {room.status === 'scheduled' ? (
          <LiveLessonPlaceholder
            icon={<Radio size={31} />}
            title={t('Эфир скоро начнётся')}
            body={t('Оставайтесь на странице — трансляция появится автоматически.')}
          />
        ) : embedUrl ? (
          <iframe
            title={room.title}
            src={embedUrl}
            className="h-full w-full border-0"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : streamUrl ? (
          <LiveLessonPlaceholder
            icon={<ExternalLink size={29} />}
            title={t('Трансляция на внешней площадке')}
            body={t('Откройте эфир в приложении провайдера.')}
            action={
              <a
                className="btn btn-primary btn-md mt-4"
                href={streamUrl}
                target="_blank"
                rel="noreferrer"
              >
                {t('Открыть эфир')} <ExternalLink size={15} />
              </a>
            }
          />
        ) : (
          <LiveLessonPlaceholder
            icon={<Radio size={31} />}
            title={room.status === 'ended' ? t('Эфир завершён') : t('Ожидаем ведущего')}
            body={
              room.status === 'ended'
                ? t('Запись будет добавлена позже.')
                : t('Ссылка на трансляцию появится здесь перед началом.')
            }
          />
        )}
      </div>

      {room.reactionsEnabled && (
        <div className="flex flex-wrap items-center justify-center gap-1 border-b border-[#d9e8e6] bg-white px-3 py-2.5 sm:justify-start">
          <span className="mr-2 hidden text-[11px] font-bold text-ink-500 sm:inline">
            {t('Реакции')}
          </span>
          {reactions.map(([id, symbol]) => (
            <button
              key={id}
              type="button"
              disabled={sending}
              className="relative grid h-9 min-w-10 place-items-center rounded-xl text-lg transition hover:-translate-y-0.5 hover:bg-[#e5f5f2]"
              onClick={() => void perform('/reactions', { reaction: id })}
            >
              {symbol}
              {(room.reactions[id] ?? 0) > 0 && (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-[#087b77] px-1 text-[10px] font-bold text-white">
                  {room.reactions[id]}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-3 border-b border-[#d9e8e6] p-4 lg:border-b-0 lg:border-r sm:p-5">
          <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.09em] text-[#087b77]">
            <Sparkles size={15} /> {t('Интерактивы')}
          </div>
          {room.polls.map((poll) => (
            <article key={poll.id} className="rounded-2xl border border-[#dce9e7] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <h4 className="text-sm font-bold leading-5 text-ink-900">{poll.prompt}</h4>
                <span
                  className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${poll.active ? 'bg-[#dcf4f0] text-[#087b77]' : 'bg-ink-100 text-ink-500'}`}
                >
                  {poll.active ? t('Открыт') : t('Закрыт')}
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {poll.options.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!poll.active || sending}
                    className={`relative flex w-full items-center justify-between overflow-hidden rounded-xl border px-3 py-2.5 text-left text-xs font-bold ${poll.myOptionId === option.id ? 'border-[#31b5ac] text-[#076a67]' : 'border-ink-100 text-ink-700'}`}
                    onClick={() => void perform(`/polls/${poll.id}/vote`, { optionId: option.id })}
                  >
                    <span
                      className="absolute inset-y-0 left-0 bg-[#dff4f1]"
                      style={{ width: `${option.percent}%` }}
                    />
                    <span className="relative">{option.label}</span>
                    <span className="relative num">{option.percent}%</span>
                  </button>
                ))}
              </div>
              <div className="mt-2 text-[10px] text-ink-400">
                {t('Ответили: {count}', { count: poll.totalVotes })}
              </div>
            </article>
          ))}
          {room.polls.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[#cbdedb] p-7 text-center text-xs text-ink-500">
              {t('Ведущий пока не запустил интерактив.')}
            </div>
          )}
        </div>

        <div className="flex min-h-[430px] flex-col bg-white">
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div>
              <div className="text-sm font-bold text-ink-900">{t('Обсуждение')}</div>
              <div className="text-[10px] text-ink-400">{t('Комментарии и вопросы')}</div>
            </div>
            <MessageCircle size={18} className="text-[#15958f]" />
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {room.messages.map((entry) => (
              <article
                key={entry.id}
                className={`rounded-xl border p-3 ${entry.pinned ? 'border-[#efc47e] bg-[#fffaf0]' : entry.mine ? 'border-[#bfe3df] bg-[#f2fbf9]' : 'border-ink-100'}`}
              >
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="font-bold text-ink-800">{entry.authorName}</span>
                  {entry.authorType === 'admin' && (
                    <span className="rounded bg-[#dff4f1] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#087b77]">
                      {t('Ведущий')}
                    </span>
                  )}
                  {entry.kind === 'question' && (
                    <span className="rounded bg-[#fff0dc] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#9d6314]">
                      {t('Вопрос')}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-[11px] leading-5 text-ink-700">
                  {entry.body}
                </p>
                <div className="mt-1.5 text-[10px] text-ink-400">
                  {new Date(entry.createdAt).toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </article>
            ))}
            {room.messages.length === 0 && (
              <div className="grid min-h-44 place-items-center text-center text-xs text-ink-400">
                <div>
                  <MessageCircle className="mx-auto mb-2 text-ink-300" size={24} />
                  {t('Напишите первое сообщение')}
                </div>
              </div>
            )}
          </div>
          {(room.chatEnabled || room.qaEnabled) && (
            <div className="border-t border-ink-100 p-3">
              {room.chatEnabled && room.qaEnabled && (
                <div className="mb-2 grid grid-cols-2 rounded-lg bg-paper-hover p-1">
                  <button
                    type="button"
                    className={`rounded-md px-2 py-1.5 text-[10px] font-bold ${messageKind === 'comment' ? 'bg-white text-[#087b77] shadow-sm' : 'text-ink-500'}`}
                    onClick={() => setMessageKind('comment')}
                  >
                    {t('Комментарий')}
                  </button>
                  <button
                    type="button"
                    className={`rounded-md px-2 py-1.5 text-[10px] font-bold ${messageKind === 'question' ? 'bg-white text-[#a86617] shadow-sm' : 'text-ink-500'}`}
                    onClick={() => setMessageKind('question')}
                  >
                    {t('Вопрос')}
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2 rounded-xl border border-ink-200 p-2 focus-within:border-[#60bdb6]">
                <textarea
                  className="min-h-14 flex-1 resize-none border-0 bg-transparent px-1 text-xs leading-5 outline-none"
                  value={message}
                  maxLength={2000}
                  placeholder={
                    (!room.chatEnabled && room.qaEnabled) || messageKind === 'question'
                      ? t('Задайте вопрос ведущему…')
                      : t('Напишите комментарий…')
                  }
                  onChange={(event) => setMessage(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={t('Отправить')}
                  disabled={!message.trim() || sending}
                  className="grid h-9 w-9 place-items-center rounded-lg bg-[#0d918a] text-white disabled:opacity-40"
                  onClick={() => void submitMessage()}
                >
                  <Send size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      {error && (
        <div className="border-t border-red-100 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}
    </section>
  )
}

function LiveLessonPlaceholder({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode
  title: string
  body: string
  action?: React.ReactNode
}) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[#041f22] p-6 text-center text-white">
      <div>
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-white/10 bg-white/10 text-[#8ce0d8]">
          {icon}
        </span>
        <h3 className="mt-4 text-xl font-bold">{title}</h3>
        <p className="mx-auto mt-2 max-w-md text-xs leading-5 text-white/55">{body}</p>
        {action}
      </div>
    </div>
  )
}

/**
 * The admin's course preview has no learner session, so it cannot open the live room: a live lesson
 * is a card with its schedule instead.
 */
function LiveLessonPreview({ lesson }: { lesson: Lesson }) {
  const t = useLearnerT()
  return (
    <section
      className="overflow-hidden rounded-[20px] border border-[#d4e7e5] bg-[#f2f8f7]"
      data-testid="learner-live-lesson-preview"
    >
      <div className="flex items-center gap-3 bg-[#063f43] px-4 py-3.5 text-white">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-[#8ce0d8]">
          <Radio size={20} />
        </span>
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.13em] text-white/55">
            {t('Прямой эфир')}
          </div>
          <div className="text-sm font-bold">{formatDateTime(lesson.liveStartAt)}</div>
        </div>
      </div>
      <p className="p-4 text-sm leading-6 text-ink-600">
        {t(
          'Здесь фармацевт увидит трансляцию, чат и вопросы ведущему. В предпросмотре эфир не подключается.',
        )}
      </p>
    </section>
  )
}

function safeLearnerLiveUrl(raw: string | null): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function learnerEmbedUrl(
  raw: string | null,
  provider: CourseLiveRoomDto['provider'],
): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    const host = url.hostname.toLowerCase()
    if (
      provider === 'youtube' &&
      ['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(host)
    ) {
      const id = url.searchParams.get('v') ?? url.pathname.split('/').filter(Boolean).at(-1)
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : null
    }
    if (provider === 'youtube' && host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0]
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0` : null
    }
    if (provider === 'vimeo' && ['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
      const id = url.pathname.split('/').filter(Boolean).at(-1)
      return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}?autoplay=1` : null
    }
    return null
  } catch {
    return null
  }
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}

function EventCard({ event, compact = false }: { event: TrainingEvent; compact?: boolean }) {
  const t = useLearnerT()
  const availableSeats = Math.max(0, event.capacity - event.occupied)
  return (
    <article
      className={`rounded-2xl border border-ink-100 bg-white ${compact ? 'p-4' : 'p-5'} shadow-card`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-brand-green-700">
            {t('Очное мероприятие')}
          </div>
          <h3 className="mt-1 font-bold text-ink-900">{event.title}</h3>
        </div>
        <span className="chip chip-blue">{t('{count} мест', { count: availableSeats })}</span>
      </div>
      <div className="mt-4 space-y-2 text-sm font-semibold text-ink-500">
        <div className="flex items-center gap-2">
          <CalendarDays size={16} /> {formatDateTime(event.startsAt)}
        </div>
        <div className="flex items-center gap-2">
          <MapPin size={16} /> {[event.city, event.address].filter(Boolean).join(' · ')}
        </div>
      </div>
      {event.mapUrl && (
        <a
          className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-brand-green-700"
          href={event.mapUrl}
          target="_blank"
          rel="noreferrer"
        >
          {t('Открыть карту')} <ExternalLink size={14} />
        </a>
      )}
    </article>
  )
}

function CertificateCard({ certificate }: { certificate: Certificate }) {
  const content = (
    <>
      <Award className="mt-0.5 text-brand-green-700" size={24} aria-hidden="true" />
      <span className="min-w-0">
        <span className="block break-words text-sm font-bold leading-5 text-ink-900 sm:text-base">
          {certificate.programName}
        </span>
        <span className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-semibold leading-5 text-ink-400">
          <span className="min-w-0 break-all">№ {certificate.number}</span>
          <span aria-hidden="true" className="text-ink-300">
            •
          </span>
          <span className="whitespace-nowrap">{formatDate(certificate.issuedAt)}</span>
        </span>
      </span>
      <span className="col-start-2 flex shrink-0 items-center gap-2 sm:col-start-auto">
        {certificate.score != null && <span className="chip chip-green">{certificate.score}%</span>}
        {certificate.pdfUrl && (
          <ExternalLink className="text-ink-400" size={17} aria-hidden="true" />
        )}
      </span>
    </>
  )
  const className =
    'grid grid-cols-[28px_minmax(0,1fr)] items-start gap-3 rounded-[20px] bg-white p-4 text-left shadow-card transition hover:bg-paper sm:grid-cols-[28px_minmax(0,1fr)_auto] sm:p-5'
  return certificate.pdfUrl ? (
    <a className={className} href={certificate.pdfUrl} target="_blank" rel="noreferrer">
      {content}
    </a>
  ) : (
    <div className={className}>{content}</div>
  )
}
