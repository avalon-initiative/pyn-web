import type { Schemas } from './schema'
import { api, call } from './http'

export type Preferences = Schemas['Preferences']

export const fetchPreferences = () => call<Preferences>(api.GET('/v1/me/preferences'))

/** Merges: only the fields given change. */
export const updatePreferences = (change: Schemas['UpdatePreferencesRequest']) =>
  call<Preferences>(api.PATCH('/v1/me/preferences', { body: change }))
