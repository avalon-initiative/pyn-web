import type {
  Announcement,
  CreateAnnouncementRequest,
  UpdateAnnouncementRequest,
} from '@avalon-initiative/pyn-common-ui'
import type { AnnouncementPage } from '../types/dashboard.types'
import { api, call } from './http'

export const listAnnouncements = (limit: number, before?: number) =>
  call<AnnouncementPage>(api.GET('/v1/announcements', { params: { query: { limit, before } } }))

export const getAnnouncement = (id: number) =>
  call<Announcement>(api.GET('/v1/announcements/{id}', { params: { path: { id } } }))

export const listAllAnnouncements = (limit: number, before?: number) =>
  call<AnnouncementPage>(
    api.GET('/v1/admin/announcements', { params: { query: { limit, before } } }),
  )

export const createAnnouncement = (body: CreateAnnouncementRequest) =>
  call<Announcement>(api.POST('/v1/admin/announcements', { body }))

export const updateAnnouncement = (id: number, body: UpdateAnnouncementRequest) =>
  call<Announcement>(api.PATCH('/v1/admin/announcements/{id}', { params: { path: { id } }, body }))

export const deleteAnnouncement = (id: number) =>
  call<void>(api.DELETE('/v1/admin/announcements/{id}', { params: { path: { id } } }))
