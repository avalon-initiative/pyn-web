import type { RepoRef } from '@avalon-initiative/pyn-common-ui'
import { api, call } from './http'
import type { Schemas } from './schema'

type Wire = Schemas

export type IssueQuery = {
  state?: 'open' | 'closed'
  type?: string
  label?: string
  milestone?: string
  before?: number
  limit?: number
}

const at = (r: RepoRef, number: number) => ({ params: { path: { ...r, number } } })

export const listIssues = (r: RepoRef, query: IssueQuery = {}) =>
  call<Wire['IssuePage']>(
    api.GET('/v1/repos/{owner}/{name}/issues', { params: { path: r, query } }),
  )

export const listIssueTemplates = (r: RepoRef) =>
  call<Wire['IssueTemplates']>(
    api.GET('/v1/repos/{owner}/{name}/issue-templates', { params: { path: r } }),
  )

export const createIssue = (r: RepoRef, body: Wire['CreateIssue']) =>
  call<Wire['Issue']>(api.POST('/v1/repos/{owner}/{name}/issues', { params: { path: r }, body }))

export const getIssue = (r: RepoRef, n: number) =>
  call<Wire['Issue']>(api.GET('/v1/repos/{owner}/{name}/issues/{number}', at(r, n)))

export const updateIssue = (r: RepoRef, n: number, body: Wire['UpdateIssue']) =>
  call<Wire['Issue']>(api.PATCH('/v1/repos/{owner}/{name}/issues/{number}', { ...at(r, n), body }))

export const closeIssue = (r: RepoRef, n: number, reason: Wire['IssueCloseReason']) =>
  call<Wire['Issue']>(
    api.POST('/v1/repos/{owner}/{name}/issues/{number}/close', { ...at(r, n), body: { reason } }),
  )

export const reopenIssue = (r: RepoRef, n: number) =>
  call<Wire['Issue']>(api.POST('/v1/repos/{owner}/{name}/issues/{number}/reopen', at(r, n)))

export const listIssueComments = (r: RepoRef, n: number, after?: number) =>
  call<Wire['IssueCommentPage']>(
    api.GET('/v1/repos/{owner}/{name}/issues/{number}/comments', {
      params: { path: { ...r, number: n }, query: { after, limit: 100 } },
    }),
  )

export const listIssueEvents = (r: RepoRef, n: number, after?: number) =>
  call<Wire['IssueEventPage']>(
    api.GET('/v1/repos/{owner}/{name}/issues/{number}/events', {
      params: { path: { ...r, number: n }, query: { after, limit: 100 } },
    }),
  )

export const commentIssue = (r: RepoRef, n: number, body: Wire['CreateIssueComment']) =>
  call<Wire['IssueComment']>(
    api.POST('/v1/repos/{owner}/{name}/issues/{number}/comments', { ...at(r, n), body }),
  )

export const deleteIssueComment = (r: RepoRef, n: number, id: number) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/issues/{number}/comments/{id}', {
      params: { path: { ...r, number: n, id } },
    }),
  )

export const editIssueComment = (r: RepoRef, n: number, id: number, body: string) =>
  call<Wire['IssueComment']>(
    api.PATCH('/v1/repos/{owner}/{name}/issues/{number}/comments/{id}', {
      params: { path: { ...r, number: n, id } },
      body: { body },
    }),
  )

export const addIssueLabel = (r: RepoRef, n: number, label: number) =>
  call<Wire['Issue']>(
    api.PUT('/v1/repos/{owner}/{name}/issues/{number}/labels/{label}', {
      params: { path: { ...r, number: n, label } },
    }),
  )

export const removeIssueLabel = (r: RepoRef, n: number, label: number) =>
  call<Wire['Issue']>(
    api.DELETE('/v1/repos/{owner}/{name}/issues/{number}/labels/{label}', {
      params: { path: { ...r, number: n, label } },
    }),
  )

export const addIssueAssignee = (r: RepoRef, n: number, user: string) =>
  call<Wire['Issue']>(
    api.PUT('/v1/repos/{owner}/{name}/issues/{number}/assignees/{user}', {
      params: { path: { ...r, number: n, user } },
    }),
  )

export const removeIssueAssignee = (r: RepoRef, n: number, user: string) =>
  call<Wire['Issue']>(
    api.DELETE('/v1/repos/{owner}/{name}/issues/{number}/assignees/{user}', {
      params: { path: { ...r, number: n, user } },
    }),
  )

export const listAssignees = (r: RepoRef, q?: string) =>
  call<Wire['IssueAssigneeCandidates']>(
    api.GET('/v1/repos/{owner}/{name}/assignees', {
      params: { path: r, query: { q: q || undefined } },
    }),
  )

export const addIssueTeam = (r: RepoRef, n: number, team: string) =>
  call<Wire['Issue']>(
    api.PUT('/v1/repos/{owner}/{name}/issues/{number}/team-assignees/{team}', {
      params: { path: { ...r, number: n, team } },
    }),
  )

export const removeIssueTeam = (r: RepoRef, n: number, team: string) =>
  call<Wire['Issue']>(
    api.DELETE('/v1/repos/{owner}/{name}/issues/{number}/team-assignees/{team}', {
      params: { path: { ...r, number: n, team } },
    }),
  )

export const listLabels = (r: RepoRef) =>
  call<Wire['IssueLabel'][]>(api.GET('/v1/repos/{owner}/{name}/labels', { params: { path: r } }))

export const createLabel = (r: RepoRef, body: Wire['CreateIssueLabel']) =>
  call<Wire['IssueLabel']>(
    api.POST('/v1/repos/{owner}/{name}/labels', { params: { path: r }, body }),
  )

export const updateLabel = (r: RepoRef, label: number, body: Wire['UpdateIssueLabel']) =>
  call<Wire['IssueLabel']>(
    api.PATCH('/v1/repos/{owner}/{name}/labels/{label}', {
      params: { path: { ...r, label } },
      body,
    }),
  )

export const deleteLabel = (r: RepoRef, label: number) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/labels/{label}', { params: { path: { ...r, label } } }),
  )

export const issueBoards = (r: RepoRef, n: number) =>
  call<Wire['IssueBoardList']>(api.GET('/v1/repos/{owner}/{name}/issues/{number}/boards', at(r, n)))
