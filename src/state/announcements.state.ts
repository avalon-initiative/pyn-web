import type { Announcement } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { describeError } from './error.state'

export const ANNOUNCEMENT_PAGE = 25

export const announcementPath = (a: Pick<Announcement, 'id'>) => `/_/announcements/${a.id}`

/** A `400 invalid_request` on publish is a title or link the server refuses. */
export function announcementError(e: unknown): string {
  if (e instanceof ApiError && e.status === 400 && e.code === 'invalid_request')
    return `The server did not accept this announcement: ${e.message}. Check the title and the link, then try again.`
  return describeError(e)
}

/** The page's 404 covers both a missing and an expired announcement. */
export function announcementPageError(e: unknown): string {
  if (e instanceof ApiError && e.code === 'announcement_not_found')
    return 'That announcement does not exist or has expired.'
  return describeError(e)
}
