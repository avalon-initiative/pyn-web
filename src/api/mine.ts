import { api, call } from './http'
import type { Schemas } from './schema'

export type MineQuery = { after?: string; limit?: number }
type MyIssueQuery = MineQuery & { relation?: 'team_assigned' }

// The caller's open work across repositories: issues assigned, pull requests assigned or awaiting review.
export const listMyIssues = (query: MyIssueQuery = {}) =>
  call<Schemas['MyIssuePage']>(
    api.GET('/v1/me/issues', { params: { query: { ...query, state: 'open' } } }),
  )

export const listMyPulls = (query: MineQuery = {}) =>
  call<Schemas['MyPullRequestPage']>(
    api.GET('/v1/me/pulls', {
      params: { query: { ...query, relation: 'assigned_or_review_requested', state: 'open' } },
    }),
  )
