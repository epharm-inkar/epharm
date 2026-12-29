import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const source = readFileSync(path.resolve(import.meta.dirname, '../../public/old-browser.js'), 'utf8')
const run = () => new Function(source)()
const notice = () => document.getElementById('old-browser')
const proto = HTMLScriptElement.prototype as unknown as Record<string, unknown>
const original = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'noModule')

function modules(supported: boolean) {
  delete proto.noModule
  if (supported) Object.defineProperty(proto, 'noModule', { value: false, configurable: true })
}

describe('old-browser.js', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>'
  })

  afterEach(() => {
    delete proto.noModule
    if (original) Object.defineProperty(proto, 'noModule', original)
    document.body.innerHTML = ''
  })

  it('tells a browser without modules how to get in from the phone', () => {
    modules(false)
    run()
    expect(notice()?.textContent).toContain('Этот браузер устарел')
    expect(notice()?.textContent).toContain('epharm.inkar.kz/learn')
  })

  it('stays silent in a browser that can run the app, also after an ordinary error', () => {
    modules(true)
    run()
    window.dispatchEvent(new ErrorEvent('error', { message: 'Failed to fetch', error: new TypeError('Failed to fetch') }))
    expect(notice()).toBeNull()
  })

  it('speaks up when the code of the app does not parse', () => {
    modules(true)
    run()
    window.dispatchEvent(new ErrorEvent('error', { message: 'SyntaxError: Unexpected token', error: new SyntaxError('x') }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'SyntaxError: Unexpected token', error: new SyntaxError('x') }))
    expect(document.querySelectorAll('#old-browser')).toHaveLength(1)
  })

  it('never covers an app that is already on the screen', () => {
    document.body.innerHTML = '<div id="root"><main>Кабинет</main></div>'
    modules(false)
    run()
    expect(notice()).toBeNull()
  })
})
