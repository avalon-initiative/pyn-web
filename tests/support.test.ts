import { flushPromises } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPynApp } from '../src/index'
import type { PynExtension } from '../src/index'
import { applyHostConfig, parseHostConfig } from '../src/state/host-config.state'
import { SUPPORT_URL } from '../src/state/support.state'

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const signedIn = (url: string) => {
  if (url === '/v1/session') return reply(200, { user: 'alice', csrf_token: 'c' })
  if (url === '/v1/me') return reply(200, { user: 'alice', admin: false })
  if (url === '/v1/setup') return reply(200, { initialised: true })
  if (url === '/v1/repos' || url === '/v1/orgs') return reply(200, [])
  return reply(404, { code: 'not_found', message: 'x' })
}

async function open(ext?: PynExtension, hostConfig?: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => Promise.resolve(signedIn(url))),
  )
  const history = createMemoryHistory()
  history.replace('/')
  const el = document.createElement('div')
  document.body.append(el)
  const app = createPynApp(ext, history)
  if (hostConfig !== undefined)
    applyHostConfig(app, parseHostConfig(hostConfig), document.createElement('html'))
  app.mount(el)
  await flushPromises()
  await flushPromises()
  return el
}

const supportButton = () => document.querySelector<HTMLButtonElement>('[data-support-button]')

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('footer support button', () => {
  it('is shown by default and opens the dialog with the Ko-fi option', async () => {
    await open(undefined, {})
    const button = supportButton()!
    expect(button.textContent).toContain('Support pyn')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    button.focus()
    button.click()
    await flushPromises()
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(document.activeElement).toBe(dialog)
    const options = dialog.querySelectorAll('[data-support-option]')
    expect(options).toHaveLength(1)
    const link = options[0].querySelector('a')!
    expect(link.getAttribute('href')).toBe(SUPPORT_URL)
    expect(SUPPORT_URL).toBe('https://ko-fi.com/pynlab')
    expect(link.textContent).toContain('Support us on Ko-fi')
    const qr = options[0].querySelector('img')!
    expect(qr.getAttribute('alt')).toBe('QR code for the pyn Ko-fi page')
    expect(qr.getAttribute('src')).toMatch(/kofi-qr/)
    expect(document.querySelector('script[src*="ko-fi"], iframe')).toBeNull()
  })

  it('closes with Escape and returns focus to the footer button', async () => {
    await open()
    const button = supportButton()!
    button.focus()
    button.click()
    await flushPromises()
    document
      .querySelector('[role="dialog"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(document.activeElement).toBe(button)
  })

  it('is hidden when the host turns it off', async () => {
    await open(undefined, { support: false })
    expect(document.body.textContent).toContain('web v')
    expect(supportButton()).toBeNull()
  })

  it('is hidden through the createPynApp option', async () => {
    await open({ support: false }, {})
    expect(document.body.textContent).toContain('web v')
    expect(supportButton()).toBeNull()
  })
})
