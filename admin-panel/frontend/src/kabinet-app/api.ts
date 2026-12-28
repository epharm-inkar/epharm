// Everything the cabinet asks the server for. Whose eyes the page is seen with goes with every request.

import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

export type Role = 'director' | 'division' | 'manager' | 'pharmacy'
export interface View {
  role: Role
  id: string | null
}

export interface ReviewsStatus {
  connected: boolean
  syncedAt: string | null
  error: string | null
  ratingsAt: string | null
}
export interface Me {
  admin: boolean
  name: string
  role: Role
  scopeId: string | null
  delivery: boolean
  peopleSignIn: boolean
  reviews: ReviewsStatus
  /** The bot of the site may pass complaints on by itself. */
  bridge: boolean
}
export interface Place {
  profileId: number
  city: string
  address: string
  division: number | null
  director: string
  manager: string
}
export interface People {
  divisions: { number: number; director: string; pharmacies: number }[]
  managers: { name: string; divisions: number[]; pharmacies: number }[]
  pharmacies: Place[]
}
export interface Figures {
  amount: number
  receipts: number
  promoAmount: number
  amountBefore: number
  receiptsBefore: number
  promoAmountBefore: number
}
export interface Rating {
  firmId: string
  rating: number | null
  ratingsCount: number
  reviewsYear: number
  negativeYear: number
  reviewsMonth: number
  negativeMonth: number
}
export interface Pharmacy extends Place {
  category: string
  figures: Figures
  rating: Rating | null
  coursePeople: number
  coursePassed: number
  openComplaints: number
  openTasks: number
  lateTasks: number
  /** Products that stopped selling here, and what that costs in a week. */
  stopped: number
  lost: number
}
export interface Course {
  id: string
  name: string
  people: number
  passed: number
  started: number
  dueOn: string | null
}
export interface Learner {
  name: string
  profileId: number
  city: string
  address: string
  manager: string
  state: 'passed' | 'started' | 'none'
  progress: number
  passedOn: string | null
}
export interface Todo {
  kind: 'complaint' | 'review' | 'task' | 'course' | 'product' | 'sales'
  urgent: boolean
  title: string
  text: string
  action: string
  to: string
}
export interface Scope {
  role: Role
  id: string | null
  title: string
  subtitle: string
  pharmacies: number
}
export interface Overview {
  scope: Scope
  from: string
  to: string
  previousFrom: string
  previousTo: string
  complete: boolean
  totals: Figures
  daily: { day: string; amount: number; receipts: number; amountBefore: number }[]
  pharmacies: Pharmacy[]
  courses: Course[]
  stoppedProducts: number
  lost: number
  /** With those whose pharmacy is not known. */
  openComplaints: number
  todo: Todo[]
  ratingsAt: string | null
}
export interface Product {
  productId: number
  name: string
  manufacturer: string
  amount: number
  amountBefore: number
  quantity: number
  promo: boolean
  stockPharmacies: number | null
}
export interface Gap {
  productId: number
  name: string
  manufacturer: string
  pharmacies: number
  of: number
  weeklyPerPharmacy: number
  where: string[]
}
export interface Report {
  from: string
  to: string
  risers: Product[]
  fallers: Product[]
  promoProducts: Product[]
  gaps: { missing: Gap[]; stopped: Gap[] }
  stockReadAt: string | null
}
/** One product the pharmacies of the view stopped selling or never sold; `lost` is a week, `empty` have none on the shelf. */
export interface Loss {
  productId: number
  name: string
  manufacturer: string
  pharmacies: number
  of: number
  lost: number
  empty: number
}
export interface PharmacyLoss {
  profileId: number
  stopped: number
  stoppedLost: number
  missing: number
  missingLost: number
}
export interface Losses {
  from: string
  to: string
  weekFrom: string
  coreProducts: number
  assessed: number
  stockReadAt: string | null
  stoppedLost: number
  stoppedLostEmpty: number
  missingLost: number
  stopped: Loss[]
  missing: Loss[]
  pharmacies: PharmacyLoss[]
}
export type SaleState = 'stopped' | 'missing' | 'sells' | 'rare'
export interface ProductRow extends Omit<Place, 'director'> {
  state: SaleState
  stock: number
  lastSale: string | null
  week: number
  usual: number
  lost: number
}
export interface ProductReport {
  productId: number
  name: string
  manufacturer: string
  core: boolean
  weekFrom: string
  to: string
  stockReadAt: string | null
  weeks: { from: string; to: string; amount: number }[]
  lost: number
  pharmacies: ProductRow[]
}
export interface Pharmacist extends Place {
  id: string
  name: string
  receipts: number
  receiptsBefore: number
  amount: number
  amountBefore: number
  promoPacks: number
  courses: number
  coursesPassed: number
  openTasks: number
  lateTasks: number
  rescued: number
  rescuedAmount: number
}
export interface Pharmacists {
  from: string | null
  to: string | null
  people: Pharmacist[]
}
export interface Rescue {
  id: string
  profileId: number
  pharmacistId: string
  pharmacist: string
  product: string
  amount: number
  way: 'pickup' | 'courier'
  fromProfileId: number | null
  fromPlace: string
  status: 'waiting' | 'paid' | 'done' | 'cancelled'
  createdAt: string
}
export interface Rescues {
  connected: boolean
  from: string
  to: string
  items: Rescue[]
}
export interface Complaint {
  signal: {
    id: string
    source: string
    profileId: number | null
    place: string
    receivedAt: string
    topic: string
    text: string
    status: 'new' | 'in_work' | 'resolved'
    resolution: string
    updatedBy: string
    updatedAt: string
    history: { at?: string; by?: string; status?: string; note?: string }[]
  }
  urgent: boolean
  manager: string
  division: number | null
  hours: number
  tasks: string[]
}
export interface Review {
  id: string
  profileId: number | null
  place: string
  manager: string
  author: string
  rating: number
  text: string
  topics: string[]
  createdAt: string
  answered: boolean
  answer: string
  draft: string
  canReply: boolean
  url: string
}
export interface Reviews {
  status: ReviewsStatus
  total: number
  waiting: number
  items: Review[]
}
export type Executor = 'pharmacy' | 'pharmacist' | 'manager' | 'division'
export type Repeat = 'none' | 'weekly' | 'monthly'
export interface Target {
  id: string
  title: string
  profileId: number | null
  manager: string
  status: 'new' | 'sent' | 'returned' | 'accepted'
  comment: string
  photos: string[]
  doneBy: string
  doneAt: string | null
  reviewNote: string
  reviewedBy: string
  link: string | null
}
export interface Task {
  id: string
  title: string
  body: string
  executor: Executor
  dueOn: string
  repeat: Repeat
  photo: boolean
  signalId: string | null
  createdBy: string
  createdAs: string
  createdAt: string
  cancelled: boolean
  late: boolean
  total: number
  accepted: number
  waiting: number
  targets: Target[] | null
}
export interface Audience {
  divisions: number[]
  managers: string[]
  cities: string[]
  pharmacies: number[]
  pharmacists: string[]
}
export interface TaskDraft {
  title: string
  body: string
  executor: Executor
  audience: Audience
  dueOn: string
  repeat: Repeat
  photo: boolean
  signalId: string | null
}
export interface ReportPage {
  title: string
  body: string
  receiver: string
  person: string
  dueOn: string
  photo: boolean
  status: Target['status']
  cancelled: boolean
  comment: string
  photos: string[]
  doneBy: string
  reviewNote: string
}
export interface Contact {
  role: Role
  scopeId: string
  title: string
  subtitle: string
  phone: string
}
export interface Notice {
  id: string
  to: string
  kind: string
  text: string
  urgent: boolean
  status: 'held' | 'queued' | 'sending' | 'sent' | 'failed'
  createdAt: string
  notBefore: string
  sentAt: string | null
  error: string
}
export interface Whatsapp {
  wanted: boolean
  status: 'absent' | 'off' | 'starting' | 'qr' | 'connected' | 'error'
  qr: string | null
  account: string
  detail: string
  seenAt: string | null
  sentToday: number
}

export const createClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 60_000 }, mutations: { retry: false } },
  })

/** The first count of a view after the morning read of sales takes a while. */
const SLOW = 180_000
const BASE = '/api/kabinet'
const who = (v: View) => (v.role === 'director' || !v.id ? { role: 'director' } : { role: v.role, id: v.id })
const key = (v: View) => `${v.role}:${v.id ?? ''}`

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api.get<Me>(`${BASE}/me`).then((r) => r.data), retry: false, staleTime: 5 * 60_000 })
export const usePeople = () =>
  useQuery({ queryKey: ['people'], queryFn: () => api.get<People>(`${BASE}/people`).then((r) => r.data), staleTime: 30 * 60_000 })
export const useOverview = (v: View) =>
  useQuery({
    queryKey: ['overview', key(v)],
    queryFn: () => api.get<Overview>(`${BASE}/overview`, { params: who(v), timeout: SLOW }).then((r) => r.data),
  })
export const useReport = (v: View) =>
  useQuery({
    queryKey: ['report', key(v)],
    queryFn: () => api.get<Report>(`${BASE}/report`, { params: { ...who(v), days: 7 }, timeout: SLOW }).then((r) => r.data),
    staleTime: 10 * 60_000,
  })
export const useProduct = (v: View, product: string) =>
  useQuery({
    queryKey: ['product', key(v), product],
    queryFn: () => api.get<ProductReport>(`${BASE}/products/${product}`, { params: who(v), timeout: SLOW }).then((r) => r.data),
    staleTime: 10 * 60_000,
  })
export const useLosses = (v: View) =>
  useQuery({
    queryKey: ['losses', key(v)],
    queryFn: () => api.get<Losses>(`${BASE}/losses`, { params: who(v), timeout: SLOW }).then((r) => r.data),
    staleTime: 10 * 60_000,
  })
export const usePharmacists = (v: View, enabled = true) =>
  useQuery({
    queryKey: ['pharmacists', key(v)],
    enabled,
    queryFn: () => api.get<Pharmacists>(`${BASE}/pharmacists`, { params: who(v), timeout: SLOW }).then((r) => r.data),
    staleTime: 5 * 60_000,
  })
export const useRescues = (v: View, days: number) =>
  useQuery({
    queryKey: ['rescues', key(v), days],
    queryFn: () => api.get<Rescues>(`${BASE}/rescues`, { params: { ...who(v), days } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })
export const useComplaints = (v: View) =>
  useQuery({ queryKey: ['complaints', key(v)], queryFn: () => api.get<Complaint[]>(`${BASE}/complaints`, { params: who(v) }).then((r) => r.data) })
export const useReviews = (v: View, filter: string) =>
  useQuery({
    queryKey: ['reviews', key(v), filter],
    queryFn: () => api.get<Reviews>(`${BASE}/reviews`, { params: { ...who(v), filter } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  })
export const useCourses = (v: View) =>
  useQuery({ queryKey: ['courses', key(v)], queryFn: () => api.get<Course[]>(`${BASE}/courses`, { params: who(v) }).then((r) => r.data) })
export const useCourse = (v: View, id: string | undefined) =>
  useQuery({
    queryKey: ['course', key(v), id],
    enabled: Boolean(id),
    queryFn: () => api.get<{ course: Course; people: Learner[] }>(`${BASE}/courses/${id}`, { params: who(v) }).then((r) => r.data),
  })
export const useTasks = (v: View) =>
  useQuery({ queryKey: ['tasks', key(v)], queryFn: () => api.get<Task[]>(`${BASE}/tasks`, { params: who(v) }).then((r) => r.data) })
export const useTask = (v: View, id: string) =>
  useQuery({ queryKey: ['task', key(v), id], queryFn: () => api.get<Task>(`${BASE}/tasks/${id}`, { params: who(v) }).then((r) => r.data), staleTime: 10_000 })
export const usePreview = (v: View, executor: Executor, audience: Audience) =>
  useQuery({
    queryKey: ['preview', key(v), executor, audience],
    queryFn: () =>
      api
        .post<{ receivers: number; pharmacies: number; names: string[] }>(`${BASE}/tasks/preview`, { executor, audience }, { params: who(v) })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
  })
export const useContacts = () =>
  useQuery({ queryKey: ['contacts'], queryFn: () => api.get<Contact[]>(`${BASE}/contacts`).then((r) => r.data), staleTime: 5 * 60_000 })
export const useNotices = () =>
  useQuery({ queryKey: ['notices'], queryFn: () => api.get<Notice[]>(`${BASE}/notices`).then((r) => r.data) })
/** While linking the QR changes every 20 seconds: the page asks often only then. */
export const useWhatsapp = () =>
  useQuery({
    queryKey: ['whatsapp'],
    queryFn: () => api.get<Whatsapp>(`${BASE}/whatsapp`).then((r) => r.data),
    refetchInterval: (q) => (q.state.data?.wanted && q.state.data.status !== 'connected' ? 3_000 : 30_000),
  })

/** After a change every number that may depend on it is read again; what the server returned is shown at once. */
function useChange<A, R>(run: (a: A) => Promise<R>, touched: string[]) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: run,
    onSuccess: () => Promise.all(touched.map((k) => client.invalidateQueries({ queryKey: [k] }))).then(() => undefined),
  })
}

export const useComplaintChange = (v: View) =>
  useChange(
    (a: { id: string; status: 'new' | 'in_work' | 'resolved'; note?: string }) =>
      api.patch<Complaint>(`${BASE}/complaints/${a.id}`, { status: a.status, note: a.note }, { params: who(v) }).then((r) => r.data),
    ['complaints', 'overview'],
  )
export const useReviewDraft = (v: View) =>
  useChange((id: string) => api.post<Review>(`${BASE}/reviews/${id}/draft`, null, { params: who(v), timeout: 90_000 }).then((r) => r.data), ['reviews'])
export const useReviewReply = (v: View) =>
  useChange(
    (a: { id: string; text: string }) =>
      api.post<Review>(`${BASE}/reviews/${a.id}/reply`, { text: a.text }, { params: who(v), timeout: 60_000 }).then((r) => r.data),
    ['reviews', 'overview'],
  )
export const useCreateTask = (v: View) =>
  useChange((draft: TaskDraft) => api.post<Task>(`${BASE}/tasks`, draft, { params: who(v) }).then((r) => r.data), ['tasks', 'overview', 'complaints', 'notices', 'pharmacists'])
export const useCheckTarget = (v: View) =>
  useChange(
    (a: { task: string; target: string; accept: boolean; note?: string }) =>
      api.post<Task>(`${BASE}/tasks/${a.task}/targets/${a.target}`, { accept: a.accept, note: a.note }, { params: who(v) }).then((r) => r.data),
    ['task', 'tasks', 'overview'],
  )
export const useCancelTask = (v: View) =>
  useChange((id: string) => api.delete(`${BASE}/tasks/${id}`, { params: who(v) }).then(() => undefined), ['task', 'tasks', 'overview'])
export const useSetPhone = () =>
  useChange((a: { role: Role; scopeId: string; phone: string }) => api.put<Contact[]>(`${BASE}/contacts`, a).then((r) => r.data), ['contacts'])
export const useWantWhatsapp = () =>
  useChange((wanted: boolean) => api.put<Whatsapp>(`${BASE}/whatsapp`, { wanted }).then((r) => r.data), ['whatsapp'])
export const makeLink = (role: Role, scopeId: string) =>
  api.post<{ url: string }>(`${BASE}/links`, { role, scopeId }).then((r) => r.data.url)

// ── The page of a task's receiver ──
export const useReportPage = (token: string) =>
  useQuery({ queryKey: ['page', token], queryFn: () => api.get<ReportPage>(`${BASE}/t/${token}`).then((r) => r.data), retry: false })
export const pageApi = {
  photo: (token: string, file: Blob) => {
    const form = new FormData()
    form.append('file', file, 'photo.jpg')
    return api.post<ReportPage>(`${BASE}/t/${token}/photos`, form, { timeout: 90_000 }).then((r) => r.data)
  },
  drop: (token: string, index: number) => api.delete<ReportPage>(`${BASE}/t/${token}/photos/${index}`).then((r) => r.data),
  send: (token: string, comment: string, doneBy: string) =>
    api.post<ReportPage>(`${BASE}/t/${token}`, { comment, doneBy }).then((r) => r.data),
}
