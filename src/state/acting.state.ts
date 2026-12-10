import { ref } from 'vue'
import type { ActiveAccessSession } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { setAccessToken } from './csrf.state'

/** The access session this page shows: the account acted as and the session; null otherwise. */
export const acting = ref<{ user: string; session: ActiveAccessSession } | null>(null)
/** The server says the held access session is over; only leaving it is left to do. */
export const accessEnded = ref(false)

export const isActing = () => acting.value !== null

export function startActing(user: string, session: ActiveAccessSession, csrfToken: string) {
  setAccessToken(csrfToken)
  acting.value = { user, session }
}

let leaving = false

/** While this tab leaves, its token is refused on purpose; that is not the session running out. */
export function setLeaving(on: boolean) {
  leaving = on
}

export function clearActing() {
  leaving = false
  setAccessToken('')
  acting.value = null
  accessEnded.value = false
}

let staleHandler: (() => void) | null = null

/** Registers what to do when a write is refused as if this page were another identity. */
export function onStaleIdentity(handler: (() => void) | null) {
  staleHandler = handler
}

export function reportAccessSession(code: string) {
  if (code === 'access_session_ended') accessEnded.value ||= !leaving
  else if (code === 'csrf_failed') staleHandler?.()
}

export const ACCESS_CHANNEL = 'pyn.access-session'
// One channel for both directions, so a tab never hears its own announcement.
const channel =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(ACCESS_CHANNEL)

/** Tells the other tabs that the browser's identity changed, and whether by signing out. */
export const announceAccessChange = (signedOut = false) =>
  channel?.postMessage(signedOut ? 'signed-out' : 'changed')

export function onAccessChange(handler: ((signedOut: boolean) => void) | null) {
  if (channel) channel.onmessage = handler && ((e) => handler(e.data === 'signed-out'))
}

/** Calls `changed` when `GET /v1/me` reports no session, or another account or access session than the
 *  page shows. `shown` is read after the answer and is empty once the page has no account. */
export async function checkIdentity(
  read: () => Promise<{ user: string; access_session?: { id: string } | null }>,
  shown: () => string,
  changed: () => void,
) {
  const me = await read().catch((e) => {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  })
  const user = shown()
  if (!user) return
  const session = me?.access_session?.id ?? null
  if (me?.user !== user || session !== (acting.value?.session.id ?? null)) changed()
}

// Account, organization, server administration and creation pages: the server refuses all of them to a session.
const CLOSED_PREFIXES = [
  '/_/settings',
  '/_/admin',
  '/_/new',
  '/_/new-org',
  '/_/orgs',
  '/_/invitations',
  '/_/watching',
  '/_/people',
  '/_/x',
]
const CLOSED_ROUTES = new Set([
  'fork',
  'owner-usage',
  'org-members',
  'org-teams',
  'org-team',
  'org-audit',
  'org-settings',
  'org-settings-members',
  'org-settings-teams',
  'org-settings-policy',
  'org-settings-usage',
  'org-settings-audit',
  'settings-members',
  'settings-roles',
  'settings-storage',
])

export const closedPath = (path: string) =>
  CLOSED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))

/** Whether an access session may not open the page. */
export const closedToSession = (route: { path: string; name?: unknown }) =>
  closedPath(route.path) || CLOSED_ROUTES.has(String(route.name ?? ''))
