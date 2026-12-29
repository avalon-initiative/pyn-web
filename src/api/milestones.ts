import type { RepoRef } from '@avalon-initiative/pyn-common-ui'
import { call, api } from './http'
import { everyPage } from './paging'
import type { Schemas } from './schema'

type Wire = Schemas
type State = Wire['IssueState']

const at = (r: RepoRef, milestone: number) => ({ params: { path: { ...r, milestone } } })

export const listMilestones = (r: RepoRef, state: State, after?: string, limit?: number) =>
  call<Wire['MilestonePage']>(
    api.GET('/v1/repos/{owner}/{name}/milestones', {
      params: { path: r, query: { state, after, limit } },
    }),
  )

export const allMilestones = (r: RepoRef, state: State) =>
  everyPage(
    (after) => listMilestones(r, state, after, 100),
    (p) => p.milestones,
  )

export const getMilestone = (r: RepoRef, n: number) =>
  call<Wire['Milestone']>(api.GET('/v1/repos/{owner}/{name}/milestones/{milestone}', at(r, n)))

export const createMilestone = (r: RepoRef, body: Wire['CreateMilestone']) =>
  call<Wire['Milestone']>(
    api.POST('/v1/repos/{owner}/{name}/milestones', { params: { path: r }, body }),
  )

export const updateMilestone = (r: RepoRef, n: number, body: Wire['UpdateMilestone']) =>
  call<Wire['Milestone']>(
    api.PATCH('/v1/repos/{owner}/{name}/milestones/{milestone}', { ...at(r, n), body }),
  )

export const deleteMilestone = (r: RepoRef, n: number) =>
  call<void>(api.DELETE('/v1/repos/{owner}/{name}/milestones/{milestone}', at(r, n)))

export const setIssueMilestone = (r: RepoRef, number: number, milestone: number) =>
  call<Wire['Issue']>(
    api.PUT('/v1/repos/{owner}/{name}/issues/{number}/milestone/{milestone}', {
      params: { path: { ...r, number, milestone } },
    }),
  )

export const clearIssueMilestone = (r: RepoRef, number: number) =>
  call<Wire['Issue']>(
    api.DELETE('/v1/repos/{owner}/{name}/issues/{number}/milestone', {
      params: { path: { ...r, number } },
    }),
  )
