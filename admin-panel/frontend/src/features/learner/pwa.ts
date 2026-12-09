// The pharmacist cabinet as an app on the phone's home screen (INK-444, owner 09.12.2026: «PWA… чтобы фармацевт мог
// себе на экран на телефоне установить»). The admin console shares the same index.html, so the manifest, the icons and
// the service worker are attached only while a /learn page is open.
import { useEffect, useSyncExternalStore } from 'react'

export const LEARNER_SW_URL = '/learn-sw.js'
export const LEARNER_SCOPE = '/learn'
export const INSTALL_DISMISSED_KEY = 'epharm.learner.install.dismissed'

const HEAD_TAGS: ReadonlyArray<{ tag: 'link' | 'meta'; attrs: Record<string, string> }> = [
  { tag: 'link', attrs: { rel: 'manifest', href: '/learn.webmanifest' } },
  { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/pwa/apple-touch-icon.png' } },
  { tag: 'meta', attrs: { name: 'theme-color', content: '#07877F' } },
  { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' } },
  { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' } },
  { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'ePharm' } },
  { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'default' } },
]
const MARK = 'data-learner-pwa'

/** The browser's deferred install prompt (Chrome, Edge, Samsung Internet); not in the DOM typings. */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: InstallPromptEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

function onBeforeInstallPrompt(event: Event) {
  event.preventDefault() // our own card asks, not the browser's mini-infobar
  deferredPrompt = event as InstallPromptEvent
  notify()
}

function onInstalled() {
  installed = true
  deferredPrompt = null
  notify()
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
  window.addEventListener('appinstalled', onInstalled)
}

function attachHeadTags(): () => void {
  const added = HEAD_TAGS.filter(({ tag, attrs }) => {
    const key = attrs.rel ? `rel="${attrs.rel}"` : `name="${attrs.name}"`
    return !document.head.querySelector(`${tag}[${key}]`)
  }).map(({ tag, attrs }) => {
    const element = document.createElement(tag)
    Object.entries(attrs).forEach(([name, value]) => element.setAttribute(name, value))
    element.setAttribute(MARK, '')
    document.head.appendChild(element)
    return element
  })
  return () => added.forEach((element) => element.remove())
}

/** Attaches the manifest and registers the service worker for as long as a cabinet page is mounted. */
export function useLearnerPwa(enabled = import.meta.env.PROD): void {
  useEffect(() => {
    const detach = attachHeadTags()
    if (enabled && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register(LEARNER_SW_URL, { scope: LEARNER_SCOPE }).catch(() => {
        // Without the worker the cabinet works as before, only the install prompt may not appear.
      })
    }
    return detach
  }, [enabled])
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return iosStandalone || window.matchMedia?.('(display-mode: standalone)').matches === true
}

/** iPhone and iPad (iPadOS reports a Mac with touch): no install prompt there, only «На экран Домой». */
export function isAppleMobile(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}

export type InstallMode = 'prompt' | 'ios' | 'none'

function snapshot(): InstallMode {
  if (installed || isStandalone()) return 'none'
  if (deferredPrompt) return 'prompt'
  return isAppleMobile() ? 'ios' : 'none'
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribe, snapshot, () => 'none')
}

/** Shows the browser's install dialog; true when the pharmacist agreed. */
export async function promptInstall(): Promise<boolean> {
  const event = deferredPrompt
  if (!event) return false
  deferredPrompt = null
  notify()
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === 'accepted'
}

/** Test hook: a fresh module state. */
export function resetInstallStateForTests(): void {
  deferredPrompt = null
  installed = false
  notify()
}
