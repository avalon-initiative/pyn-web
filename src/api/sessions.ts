import type { WebSession } from '@avalon-initiative/pyn-common-ui'
import { api, call } from './http'

export const listSessions = () => call<WebSession[]>(api.GET('/v1/me/sessions'))

export const endSession = (id: string) =>
  call<void>(api.DELETE('/v1/me/sessions/{id}', { params: { path: { id } } }))

export const endAllSessions = () => call<void>(api.DELETE('/v1/me/sessions'))
