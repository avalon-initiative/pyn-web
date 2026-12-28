import { ApiError } from '../api/client'

/** How long start-up may take before the loading page says so. */
export const SLOW_START_MS = 8_000

/** Whether a failed session check leaves it unknown who is signed in. */
export const sessionUnknown = (e: unknown) =>
  !(e instanceof ApiError) || e.status >= 500 || e.status === 429
