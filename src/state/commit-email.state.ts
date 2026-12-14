import { ApiError } from '../api/client'
import { describeError } from './error.state'

const REFUSED: Record<string, string> = {
  invalid_request: 'Pick one of your verified addresses, or keep your email address private.',
  email_not_found: 'That address is no longer on this account. Pick another verified address.',
  email_refused: 'That address is not verified yet. Verify it first, then pick it for commits.',
}

/** Words the commit-email refusals; other errors read as everywhere else. */
export function commitEmailError(e: unknown): string {
  return (e instanceof ApiError && REFUSED[e.code]) || describeError(e)
}
