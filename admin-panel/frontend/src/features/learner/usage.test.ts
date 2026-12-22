import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  errorTarget,
  flushCabinetEvents,
  markOpenedFromTill,
  trackCabinet,
  watchCabinet,
} from './usage'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})
afterEach(() => vi.restoreAllMocks())

it('sends one batch with the source of the visit', () => {
  localStorage.setItem('epharm.learner.tokens', JSON.stringify({ accessToken: 'a' }))
  markOpenedFromTill()
  const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
  trackCabinet('open')
  trackCabinet('section', 'earn')
  flushCabinetEvents()
  flushCabinetEvents()
  expect(send).toHaveBeenCalledTimes(1)
  const body = JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(body).toMatchObject({
    source: 'till',
    events: [
      { name: 'open', target: '' },
      { name: 'section', target: 'earn' },
    ],
  })
})

it('sends nothing for a signed-out visitor and hides long numbers of an error', () => {
  const send = vi.spyOn(globalThis, 'fetch')
  trackCabinet('open')
  flushCabinetEvents()
  expect(send).not.toHaveBeenCalled()
  expect(errorTarget(new Error('bad iin 990101300001'))).toBe('Error: bad iin #')
})

it('never sends the screens of one person under the account of the next', () => {
  localStorage.setItem('epharm.learner.tokens', JSON.stringify({ accessToken: 'first' }))
  const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))
  const signOut = watchCabinet()
  trackCabinet('section', 'earn')
  localStorage.setItem('epharm.learner.tokens', JSON.stringify({ accessToken: 'second' }))
  signOut()
  flushCabinetEvents()
  expect(send).not.toHaveBeenCalled()
})
