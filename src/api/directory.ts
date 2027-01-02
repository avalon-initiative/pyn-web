import { api, call } from './http'
import type { Schemas } from './schema'

type Search = { q?: string; after?: string; limit?: number }

export const listDirectoryPeople = (org: string, query: Search = {}) =>
  call<Schemas['DirectoryPeoplePage']>(
    api.GET('/v1/orgs/{org}/directory/people', { params: { path: { org }, query } }),
  )

export const listDirectoryTeams = (org: string, query: Search = {}) =>
  call<Schemas['DirectoryTeamPage']>(
    api.GET('/v1/orgs/{org}/directory/teams', { params: { path: { org }, query } }),
  )

export const getDirectoryCard = (org: string, user: string) =>
  call<Schemas['DirectoryCard']>(
    api.GET('/v1/orgs/{org}/directory/people/{user}', { params: { path: { org, user } } }),
  )

export const getDirectoryTeam = (org: string, team: string) =>
  call<Schemas['DirectoryTeam']>(
    api.GET('/v1/orgs/{org}/directory/teams/{team}', { params: { path: { org, team } } }),
  )

export const getContact = () => call<Schemas['ContactDetails']>(api.GET('/v1/me/contact'))

export const saveContact = (body: Schemas['ContactDetails']) =>
  call<Schemas['ContactDetails']>(api.PUT('/v1/me/contact', { body }))
