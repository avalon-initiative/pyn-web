import type { RepoRef } from '@avalon-initiative/pyn-common-ui'
import { api, call } from './http'
import type { CreateTagRequest, Tag } from '../types/repo.types'

const at = (r: RepoRef, tag: string) => ({ params: { path: { ...r, tag } } })

export const listTags = (r: RepoRef) =>
  call<Tag[]>(api.GET('/v1/repos/{owner}/{name}/tags', { params: { path: r } }))

export const createTag = (r: RepoRef, body: CreateTagRequest) =>
  call<Tag>(api.POST('/v1/repos/{owner}/{name}/tags', { params: { path: r }, body }))

export const deleteTag = (r: RepoRef, tag: string) =>
  call<void>(api.DELETE('/v1/repos/{owner}/{name}/tags/{tag}', at(r, tag)))
