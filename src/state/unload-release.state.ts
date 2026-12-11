// Marks a lock release sent while unloading, which a reloaded page could otherwise overtake.
const UNLOADING = 'pyn.releasing:'
const UNLOADING_MS = 30_000

export function markUnloading(key: string) {
  try {
    sessionStorage.setItem(UNLOADING + key, String(Date.now()))
  } catch {
    // Storage is blocked: the release is still sent.
  }
}

/** True once, just after `markUnloading` in this tab. */
export function takeUnloading(key: string): boolean {
  try {
    const at = Number(sessionStorage.getItem(UNLOADING + key))
    sessionStorage.removeItem(UNLOADING + key)
    return Date.now() - at < UNLOADING_MS
  } catch {
    return false
  }
}
