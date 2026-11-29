import { ApiError, describeError } from '../api/client'

export const ANNOUNCEMENT_PAGE = 25

/** A `400 invalid_request` on publish is a title or link the server refuses. */
export function announcementError(e: unknown): string {
  if (e instanceof ApiError && e.status === 400 && e.code === 'invalid_request')
    return `The server did not accept this announcement: ${e.message}. Check the title and the link, then try again.`
  return describeError(e)
}
