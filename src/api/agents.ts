import { api, call } from './http'
import { everyPage } from './paging'
import type { Schemas } from './schema'

type Wire = Schemas

/** The account's agent tokens; an ordinary token is not one. */
export const listAgents = async () =>
  (await call<Wire['TokenInfo'][]>(api.GET('/v1/tokens'))).filter((t) => t.agent)

export const createAgent = (body: Wire['CreateTokenRequest']) =>
  call<Wire['CreatedToken']>(api.POST('/v1/tokens', { body: { ...body, agent: true } }))

/** Every live lock of the person and their agents, with the agent that took each. */
export const agentLocks = () =>
  everyPage(
    (after) => call<Wire['MyLockPage']>(api.GET('/v1/me/locks', { params: { query: { after } } })),
    (p) => p.locks,
  )

/** What the server supports; an older one leaves a flag out. */
export const fetchCapabilities = () =>
  call<Wire['ServerCapabilities']>(api.GET('/v1/capabilities')).catch(
    () => ({}) as Wire['ServerCapabilities'],
  )
