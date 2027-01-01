import { orgPath, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { MilestoneScope, RepoRef } from '@avalon-initiative/pyn-common-ui'
import { call, api } from './http'
import { everyPage } from './paging'
import type { Schemas } from './schema'
import type { MilestoneSource } from '../types/milestone.types'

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

export const setIssueMilestone = (
  r: RepoRef,
  number: number,
  milestone: number,
  scope?: MilestoneScope,
) => {
  const params = { path: { ...r, number, milestone } }
  return call<Wire['Issue']>(
    scope === 'organization'
      ? api.PUT('/v1/repos/{owner}/{name}/issues/{number}/organization-milestone/{milestone}', {
          params,
        })
      : api.PUT('/v1/repos/{owner}/{name}/issues/{number}/milestone/{milestone}', { params }),
  )
}

export const clearIssueMilestone = (r: RepoRef, number: number) =>
  call<Wire['Issue']>(
    api.DELETE('/v1/repos/{owner}/{name}/issues/{number}/milestone', {
      params: { path: { ...r, number } },
    }),
  )

const inOrg = (org: string, milestone: number) => ({ params: { path: { org, milestone } } })

export const listOrgMilestones = (org: string, state: State, after?: string, limit?: number) =>
  call<Wire['MilestonePage']>(
    api.GET('/v1/orgs/{org}/milestones', {
      params: { path: { org }, query: { state, after, limit } },
    }),
  )

export const listOrgMilestoneIssues = (
  org: string,
  milestone: number,
  state: State,
  after?: string,
  limit?: number,
) =>
  call<Wire['MyIssuePage']>(
    api.GET('/v1/orgs/{org}/milestones/{milestone}/issues', {
      params: { path: { org, milestone }, query: { state, after, limit } },
    }),
  )

/** What an issue of the repository can be in: its own milestones and its organization's. */
export async function issueMilestones(r: RepoRef, state: State) {
  const organization = everyPage(
    (after) => listOrgMilestones(r.owner, state, after, 100),
    (p) => p.milestones,
  ).catch(() => []) // A person's repository, or a server without them.
  const [own, shared] = await Promise.all([allMilestones(r, state), organization])
  return [...own, ...shared]
}

export const repoMilestones = (r: RepoRef): MilestoneSource => ({
  href: (n) => repoPath(r, `milestones/${n}`),
  list: (state, after, limit) => listMilestones(r, state, after, limit),
  get: (n) => getMilestone(r, n),
  create: (body) => createMilestone(r, body),
  update: (n, body) => updateMilestone(r, n, body),
  remove: (n) => deleteMilestone(r, n),
})

export const orgMilestones = (org: string): MilestoneSource => ({
  href: (n) => orgPath(org, `milestones/${n}`),
  list: (state, after, limit) => listOrgMilestones(org, state, after, limit),
  get: (n) =>
    call<Wire['Milestone']>(api.GET('/v1/orgs/{org}/milestones/{milestone}', inOrg(org, n))),
  create: (body) =>
    call<Wire['Milestone']>(
      api.POST('/v1/orgs/{org}/milestones', { params: { path: { org } }, body }),
    ),
  update: (n, body) =>
    call<Wire['Milestone']>(
      api.PATCH('/v1/orgs/{org}/milestones/{milestone}', { ...inOrg(org, n), body }),
    ),
  remove: (n) => call<void>(api.DELETE('/v1/orgs/{org}/milestones/{milestone}', inOrg(org, n))),
})
