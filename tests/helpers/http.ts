import { vi } from 'vitest'

const TYPE = { 'Content-Type': 'application/json' }

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: TYPE })

export const jsonLater = (body: unknown, status = 200) => Promise.resolve(json(body, status))

/** Status first; a null body is sent empty. */
export const reply = (status: number, body: unknown = null, headers: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...TYPE, ...headers },
  })

/** The server's error body. */
export const refuse = (status: number, code: string, message = 'x') =>
  json({ code, message }, status)

/** Replaces `fetch` until `vi.unstubAllGlobals`. */
export function stubFetch<A extends unknown[], R>(handler: (...args: A) => R) {
  const mock = vi.fn(handler)
  vi.stubGlobal('fetch', mock)
  return mock
}
