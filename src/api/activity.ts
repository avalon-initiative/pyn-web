import type { RecentActivityPage } from '../types/dashboard.types'
import { api, call } from './http'

export const listMyActivity = (limit: number, before?: number) =>
  call<RecentActivityPage>(api.GET('/v1/me/activity', { params: { query: { limit, before } } }))
