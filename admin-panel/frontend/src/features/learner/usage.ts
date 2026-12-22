// What pharmacists open in the cabinet (INK-681). Until 22.12.2026 only sign-ins were stored: nobody could tell which
// section people use, where they stop, or that a page broke on their screen. Sent in small batches to our own server;
// a lost batch is not worth a retry or a message to the person.
const TOKEN_KEY = 'epharm.learner.tokens'
const SOURCE_KEY = 'epharm.learner.source'
const FLUSH_MS = 4000
const MAX_BATCH = 30

export type CabinetEventName = 'open' | 'section' | 'course' | 'lesson' | 'product' | 'error'
type CabinetEvent = { name: CabinetEventName; target: string }

let queue: CabinetEvent[] = []
let timer: number | undefined
let visit = ''

function read(storage: Storage | undefined, key: string) {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

/** The one-time entry page calls it: this tab was opened from the till. */
export function markOpenedFromTill() {
  try {
    sessionStorage.setItem(SOURCE_KEY, 'till')
  } catch {
    // Only the source of the visit is lost.
  }
}

export function cabinetSource(): 'till' | 'app' | 'browser' {
  if (read(window.sessionStorage, SOURCE_KEY) === 'till') return 'till'
  return window.matchMedia?.('(display-mode: standalone)').matches ? 'app' : 'browser'
}

export function trackCabinet(name: CabinetEventName, target = '') {
  if (queue.length >= MAX_BATCH) return
  queue.push({ name, target: target.slice(0, 120) })
  timer ??= window.setTimeout(flushCabinetEvents, FLUSH_MS)
}

export function flushCabinetEvents() {
  window.clearTimeout(timer)
  timer = undefined
  if (!queue.length) return
  const events = queue
  queue = []
  let token: string
  try {
    token = JSON.parse(read(window.localStorage, TOKEN_KEY) ?? '{}').accessToken ?? ''
  } catch {
    return
  }
  if (!token) return
  visit ||= Math.random().toString(36).slice(2, 14)
  void fetch('/api/mobile/me/cabinet-events', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      visit,
      source: cabinetSource(),
      device: window.innerWidth < 768 ? 'phone' : 'desktop',
      events,
    }),
  }).catch(() => undefined)
}

/** Long numbers (an IIN, a phone) never leave in an error text. */
export function errorTarget(error: unknown) {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  return text.replace(/\d{5,}/g, '#')
}

/** Another person on the same tab: what is not sent yet must not go out under the new account. */
function forgetVisit() {
  window.clearTimeout(timer)
  timer = undefined
  queue = []
  visit = ''
}

/** Screen errors of the cabinet and the last batch of a closing tab. Returns the clean-up. */
export function watchCabinet() {
  const onError = (event: ErrorEvent) =>
    trackCabinet('error', errorTarget(event.error ?? event.message))
  const onRejection = (event: PromiseRejectionEvent) => {
    if ((event.reason as { name?: string } | null)?.name === 'AbortError') return
    trackCabinet('error', errorTarget(event.reason))
  }
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('pagehide', flushCabinetEvents)
  return () => {
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    window.removeEventListener('pagehide', flushCabinetEvents)
    forgetVisit()
  }
}
