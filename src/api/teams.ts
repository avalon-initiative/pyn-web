import { api, call } from './http'
import type { Schemas } from './schema'

type Role = Schemas['Role']
import type { RepoTeam, TeamInfo, RepoRef } from '@avalon-initiative/pyn-common-ui'

export const listTeams = (org: string) =>
  call<TeamInfo[]>(api.GET('/v1/orgs/{org}/teams', { params: { path: { org } } }))

export const createTeam = (org: string, t: { name: string; description?: string }) =>
  call<TeamInfo>(api.POST('/v1/orgs/{org}/teams', { params: { path: { org } }, body: t }))

export const getTeam = (org: string, team: string) =>
  call<TeamInfo>(api.GET('/v1/orgs/{org}/teams/{team}', { params: { path: { org, team } } }))

export const updateTeam = (org: string, team: string, t: { name?: string; description?: string }) =>
  call<TeamInfo>(
    api.PATCH('/v1/orgs/{org}/teams/{team}', { params: { path: { org, team } }, body: t }),
  )

export const deleteTeam = (org: string, team: string) =>
  call<void>(api.DELETE('/v1/orgs/{org}/teams/{team}', { params: { path: { org, team } } }))

export const addTeamMember = (org: string, team: string, user: string) =>
  call<void>(
    api.PUT('/v1/orgs/{org}/teams/{team}/members/{user}', {
      params: { path: { org, team, user } },
    }),
  )

export const removeTeamMember = (org: string, team: string, user: string) =>
  call<void>(
    api.DELETE('/v1/orgs/{org}/teams/{team}/members/{user}', {
      params: { path: { org, team, user } },
    }),
  )

export const setTeamMemberRole = (org: string, team: string, user: string, role: string) =>
  call<void>(
    api.PUT('/v1/orgs/{org}/teams/{team}/members/{user}/role', {
      params: { path: { org, team, user } },
      body: { role: role as Schemas['TeamMemberRole'] },
    }),
  )

export const listRepoTeams = (r: RepoRef) =>
  call<RepoTeam[]>(api.GET('/v1/repos/{owner}/{name}/teams', { params: { path: r } }))

export const setRepoTeam = (r: RepoRef, team: string, role: string) =>
  call<void>(
    api.PUT('/v1/repos/{owner}/{name}/teams/{team}', {
      params: { path: { ...r, team } },
      body: { role: role as Role },
    }),
  )

export const removeRepoTeam = (r: RepoRef, team: string) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/teams/{team}', { params: { path: { ...r, team } } }),
  )
