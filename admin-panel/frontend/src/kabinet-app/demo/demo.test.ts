import type { InternalAxiosRequestConfig } from 'axios'
import { describe, expect, it } from 'vitest'
import type { Losses, Overview, People, Pharmacists, ProductReport } from '../api'
import { START } from '../example/base'
import { agoOf, ALERTS, alertsIn, camerasIn } from '../example/cameras'
import { demoAdapter, reply } from './server'

const network = () => reply('/api/kabinet/overview', { role: 'director' }) as Overview
const people = () => reply('/api/kabinet/people') as People

describe('the made-up network of the demonstration', () => {
  it('a division, a manager and a pharmacy see their own part, and the parts add up', () => {
    const all = network()
    expect(all.pharmacies).toHaveLength(60)
    const parts = people().divisions.map((d) => reply('/api/kabinet/overview', { role: 'division', id: d.number }) as Overview)
    expect(parts.map((d) => d.pharmacies.length)).toEqual([15, 15, 15, 15])
    expect(parts.reduce((a, d) => a + d.totals.amount, 0)).toBe(all.totals.amount)
    expect((reply('/api/kabinet/overview', { role: 'manager', id: people().managers[0].name }) as Overview).pharmacies).toHaveLength(5)
    expect((reply('/api/kabinet/overview', { role: 'pharmacy', id: '7' }) as Overview).totals.amount).toBe(all.pharmacies[6].figures.amount)
  })
  it('a loss is the same on the first page, in the list and on the page of the product', () => {
    const losses = reply('/api/kabinet/losses') as Losses
    expect(losses.stoppedLost).toBe(network().lost)
    expect(losses.pharmacies.reduce((a, p) => a + p.stoppedLost, 0)).toBe(losses.stoppedLost)
    const [worst] = losses.stopped
    const page = reply(`/api/kabinet/products/${worst.productId}`) as ProductReport
    expect(page.pharmacies.filter((p) => p.state === 'stopped').reduce((a, p) => a + p.lost, 0)).toBe(worst.lost)
  })
  it('pharmacists sell as much as their pharmacies', () => {
    const staff = (reply('/api/kabinet/pharmacists', { role: 'pharmacy', id: '3' }) as Pharmacists).people
    expect(staff).toHaveLength(3)
    expect(Math.abs(staff.reduce((a, x) => a + x.amount, 0) - network().pharmacies[2].figures.amount)).toBeLessThan(5)
  })
  it('gives a copy, and says no to what it does not have', async () => {
    const ask = (url: string) => demoAdapter({ url } as InternalAxiosRequestConfig)
    const first = (await ask('/api/kabinet/people')).data as People
    first.pharmacies.length = 0
    expect(((await ask('/api/kabinet/people')).data as People).pharmacies).toHaveLength(60)
    await expect(ask('/api/kabinet/contacts')).rejects.toMatchObject({ response: { status: 404 } })
    await expect(ask('/admin/users')).rejects.toMatchObject({ response: { status: 404 } })
  })
})

describe('what the cameras noticed', () => {
  it('happens while a pharmacy works, whatever the hour of the demonstration', () => {
    for (let h = 0; h < 24; h++) {
      const now = Date.UTC(2026, 11, 28, h, 30)
      for (const k of ALERTS) {
        for (let s = 0; s < 40; s++) {
          const ago = agoOf(k.id, s, now)
          expect(ago).toBeGreaterThan(0)
          expect(ago).toBeLessThanOrEqual(1_440)
          const hour = new Date(now - ago * 60_000 + 5 * 3_600_000).getUTCHours()
          if (ago >= 200) expect(hour).toBeGreaterThanOrEqual(8)
          if (k.id === 'late') expect(hour).toBe(8)
          if (k.id === 'sign') expect(hour).toBeGreaterThanOrEqual(18)
        }
      }
    }
  })
  it('an open alert is on the picture of its camera', () => {
    const places = people().pharmacies
    const alerts = alertsIn(places)
    expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length)
    expect(alerts.every((a) => Date.parse(a.at) < START)).toBe(true)
    const cameras = camerasIn(places, alerts)
    expect(cameras).toHaveLength(240)
    expect(cameras.filter((c) => c.alert).every((c) => c.alert?.state !== 'done' && c.alert?.kind.spot === c.spot)).toBe(true)
  })
})
