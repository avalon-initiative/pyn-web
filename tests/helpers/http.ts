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

/**
 * Replaces `fetch` until `vi.unstubAllGlobals`. By default the server is one without the owner lookup
 * (`legacy`) and the optional session query is dropped, so a handler need not know either.
 */
export function stubFetch<A extends unknown[], R>(handler: (...args: A) => R, legacy = true) {
  const mock = vi.fn((...args: A) => {
    const url = args[0]
    if (legacy && typeof url === 'string') {
      if (/^\/v1\/owners\/[^/?]+$/.test(url)) return json({ code: 'not_found', message: 'x' }, 404)
      if (url === '/v1/session?optional=true') args = [url.split('?')[0], ...args.slice(1)] as A
    }
    return handler(...args)
  })
  vi.stubGlobal('fetch', mock)
  return mock
}
