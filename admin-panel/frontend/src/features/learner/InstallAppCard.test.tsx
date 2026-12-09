// INK-444: the cabinet installs on the phone's home screen (PWA).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUiStore } from '@/app/store'
import { InstallAppCard } from './InstallAppCard'
import { INSTALL_DISMISSED_KEY, resetInstallStateForTests, useLearnerPwa } from './pwa'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1'

function setUserAgent(value: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(value)
}

function setStandalone(standalone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: standalone && query === '(display-mode: standalone)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

function fireInstallPrompt(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome }),
  })
  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

beforeEach(() => {
  useUiStore.setState({ language: 'ru' })
  window.localStorage.removeItem(INSTALL_DISMISSED_KEY)
  resetInstallStateForTests()
  setStandalone(false)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useUiStore.setState({ language: 'ru' })
})

describe('InstallAppCard', () => {
  it('stays hidden on a computer or phone whose browser offers no install', () => {
    setUserAgent(ANDROID)
    render(<InstallAppCard />)
    expect(screen.queryByTestId('install-app-card')).not.toBeInTheDocument()
  })

  it('opens the system install dialog from one button on Android and hides after installing', async () => {
    setUserAgent(ANDROID)
    render(<InstallAppCard />)
    const event = fireInstallPrompt('accepted')
    expect(event.defaultPrevented).toBe(true)
    expect(screen.getByText('Установите ePharm на телефон')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Установить/ }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    expect(screen.queryByTestId('install-app-card')).not.toBeInTheDocument()
  })

  it('tells an iPhone the two taps of Safari, in Kazakh too', () => {
    setUserAgent(IPHONE)
    const { rerender } = render(<InstallAppCard />)
    expect(screen.getByText('В Safari нажмите «Поделиться», затем «На экран Домой»')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Установить/ })).not.toBeInTheDocument()

    act(() => useUiStore.setState({ language: 'kk' }))
    rerender(<InstallAppCard />)
    expect(screen.getByText('ePharm-ды телефонға орнатыңыз')).toBeInTheDocument()
  })

  it('is not shown inside the installed app', () => {
    setUserAgent(IPHONE)
    setStandalone(true)
    render(<InstallAppCard />)
    expect(screen.queryByTestId('install-app-card')).not.toBeInTheDocument()
  })

  it('remembers «Не сейчас»', async () => {
    setUserAgent(IPHONE)
    const { unmount } = render(<InstallAppCard />)
    await userEvent.click(screen.getByRole('button', { name: 'Не сейчас' }))
    expect(screen.queryByTestId('install-app-card')).not.toBeInTheDocument()
    unmount()
    render(<InstallAppCard />)
    expect(screen.queryByTestId('install-app-card')).not.toBeInTheDocument()
  })
})

describe('useLearnerPwa', () => {
  it('attaches the manifest and the icons only while a cabinet page is open, and registers the worker for /learn', () => {
    const register = vi.fn().mockResolvedValue({})
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { serviceWorker: { register } }))

    const { unmount } = renderHook(() => useLearnerPwa(true))
    expect(document.head.querySelector('link[rel="manifest"]')?.getAttribute('href')).toBe('/learn.webmanifest')
    expect(document.head.querySelector('link[rel="apple-touch-icon"]')).not.toBeNull()
    expect(document.head.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#07877F')
    expect(register).toHaveBeenCalledWith('/learn-sw.js', { scope: '/learn' })

    unmount()
    expect(document.head.querySelector('link[rel="manifest"]')).toBeNull()
  })

  it('registers no worker outside a production build', () => {
    const register = vi.fn().mockResolvedValue({})
    vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), { serviceWorker: { register } }))
    const { unmount } = renderHook(() => useLearnerPwa(false))
    expect(register).not.toHaveBeenCalled()
    unmount()
  })
})
