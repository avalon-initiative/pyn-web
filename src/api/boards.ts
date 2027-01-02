import { api, call } from './http'
import type { Schemas } from './schema'
import type { BoardSource } from '../types/board.types'

type Wire = Schemas

export const listBoards = (org: string) =>
  call<Wire['BoardList']>(api.GET('/v1/orgs/{org}/boards', { params: { path: { org } } }))

export const createBoard = (org: string, body: Wire['CreateBoard']) =>
  call<Wire['Board']>(api.POST('/v1/orgs/{org}/boards', { params: { path: { org } }, body }))

export const getBoardSettings = (org: string) =>
  call<Wire['BoardSettings']>(
    api.GET('/v1/orgs/{org}/board-settings', { params: { path: { org } } }),
  )

export const setBoardSettings = (org: string, body: Wire['UpdateBoardSettings']) =>
  call<Wire['BoardSettings']>(
    api.PUT('/v1/orgs/{org}/board-settings', { params: { path: { org } }, body }),
  )

export function orgBoard(org: string, number: number): BoardSource {
  const path = { org, number }
  const at = { params: { path } }
  const issue = (repo: string, n: number) => ({ params: { path: { ...path, repo, issue: n } } })
  const status = (id: number) => ({ ...path, status: id })
  const sprint = (s: number) => ({ params: { path: { ...path, sprint: s } } })
  const held = (s: number, repo: string, n: number) => ({
    params: { path: { ...path, sprint: s, repo, issue: n } },
  })
  return {
    get: () => call(api.GET('/v1/orgs/{org}/boards/{number}', at)),
    edit: (body) => call(api.PATCH('/v1/orgs/{org}/boards/{number}', { ...at, body })),
    delete: () => call(api.DELETE('/v1/orgs/{org}/boards/{number}', at)),
    items: (query) =>
      call(api.GET('/v1/orgs/{org}/boards/{number}/items', { params: { path, query } })),
    put: (repo, n, to) =>
      call(
        api.PUT('/v1/orgs/{org}/boards/{number}/items/{repo}/{issue}', {
          ...issue(repo, n),
          body: { status: to },
        }),
      ),
    move: (repo, n, body) =>
      call(
        api.POST('/v1/orgs/{org}/boards/{number}/items/{repo}/{issue}/move', {
          ...issue(repo, n),
          body,
        }),
      ),
    filterValues: (key) =>
      call(
        api.GET('/v1/orgs/{org}/boards/{number}/filter-values', {
          params: { path, query: { key } },
        }),
      ),
    remove: (repo, n) =>
      call(api.DELETE('/v1/orgs/{org}/boards/{number}/items/{repo}/{issue}', issue(repo, n))),
    addStatus: (name) =>
      call(api.POST('/v1/orgs/{org}/boards/{number}/statuses', { ...at, body: { name } })),
    updateStatus: (id, body) =>
      call(
        api.PATCH('/v1/orgs/{org}/boards/{number}/statuses/{status}', {
          params: { path: status(id) },
          body,
        }),
      ),
    reorderStatuses: (statuses) =>
      call(api.PUT('/v1/orgs/{org}/boards/{number}/statuses/order', { ...at, body: { statuses } })),
    deleteStatus: (id, moveTo) =>
      call(
        api.DELETE('/v1/orgs/{org}/boards/{number}/statuses/{status}', {
          params: {
            path: status(id),
            query: { move_to: moveTo === null ? 'none' : String(moveTo) },
          },
        }),
      ),
    views: () => call(api.GET('/v1/orgs/{org}/boards/{number}/views', at)),
    createView: (body) => call(api.POST('/v1/orgs/{org}/boards/{number}/views', { ...at, body })),
    editView: (view, body) =>
      call(
        api.PATCH('/v1/orgs/{org}/boards/{number}/views/{view}', {
          params: { path: { ...path, view } },
          body,
        }),
      ),
    deleteView: (view) =>
      call(
        api.DELETE('/v1/orgs/{org}/boards/{number}/views/{view}', {
          params: { path: { ...path, view } },
        }),
      ),
    orderViews: (views) =>
      call(api.PUT('/v1/orgs/{org}/boards/{number}/views/order', { ...at, body: { views } })),
    sprints: () => call(api.GET('/v1/orgs/{org}/boards/{number}/sprints', at)),
    createSprint: (body) =>
      call(api.POST('/v1/orgs/{org}/boards/{number}/sprints', { ...at, body })),
    editSprint: (s, body) =>
      call(api.PATCH('/v1/orgs/{org}/boards/{number}/sprints/{sprint}', { ...sprint(s), body })),
    startSprint: (s) =>
      call(api.POST('/v1/orgs/{org}/boards/{number}/sprints/{sprint}/start', sprint(s))),
    completeSprint: (s, moveTo) =>
      call(
        api.POST('/v1/orgs/{org}/boards/{number}/sprints/{sprint}/complete', {
          params: {
            path: { ...path, sprint: s },
            query:
              typeof moveTo === 'object'
                ? {
                    move_to: 'new',
                    title: moveTo.new.title,
                    starts_on: moveTo.new.startsOn,
                    ends_on: moveTo.new.endsOn,
                  }
                : { move_to: String(moveTo) },
          },
        }),
      ),
    deleteSprint: (s, moveTo) =>
      call(
        api.DELETE('/v1/orgs/{org}/boards/{number}/sprints/{sprint}', {
          params: { path: { ...path, sprint: s }, query: { move_to: moveTo } },
        }),
      ),
    addToSprint: (s, repo, n) =>
      call(
        api.PUT(
          '/v1/orgs/{org}/boards/{number}/sprints/{sprint}/items/{repo}/{issue}',
          held(s, repo, n),
        ),
      ),
    removeFromSprint: (s, repo, n) =>
      call(
        api.DELETE(
          '/v1/orgs/{org}/boards/{number}/sprints/{sprint}/items/{repo}/{issue}',
          held(s, repo, n),
        ),
      ),
  }
}
