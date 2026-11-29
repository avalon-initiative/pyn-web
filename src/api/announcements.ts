import type { Announcement, CreateAnnouncementRequest } from '@avalon-initiative/pyn-common-ui'
import type { AnnouncementPage } from '../types/dashboard.types'
import { api, call } from './http'

export const listAnnouncements = (limit: number, before?: number) =>
  call<AnnouncementPage>(api.GET('/v1/announcements', { params: { query: { limit, before } } }))

export const createAnnouncement = (body: CreateAnnouncementRequest) =>
  call<Announcement>(api.POST('/v1/admin/announcements', { body }))

export const deleteAnnouncement = (id: number) =>
  call<void>(api.DELETE('/v1/admin/announcements/{id}', { params: { path: { id } } }))
