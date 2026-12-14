export const LANGUAGE_KEY = 'pyn.language'

/** The language to start in: the one kept on this device, then the browser's, then English. */
export function pickLanguage(
  available: readonly string[],
  kept: string | null,
  browser: readonly string[],
): string {
  const lower = (tag: string) => tag.toLowerCase()
  const baseOf = (tag: string) => lower(tag).split('-')[0]
  const exact = (tag: string) => available.find((a) => lower(a) === lower(tag))
  // `es-MX` finds `es`, and `pt` finds `pt-BR`.
  const near = (tag: string) =>
    exact(tag) ?? exact(baseOf(tag)) ?? available.find((a) => baseOf(a) === baseOf(tag))
  const fromKept = kept ? near(kept) : undefined
  if (fromKept) return fromKept
  for (const tag of browser) {
    const found = near(tag)
    if (found) return found
  }
  return 'en'
}

export function keptLanguage(): string | null {
  try {
    return localStorage.getItem(LANGUAGE_KEY)
  } catch {
    return null
  }
}

export function keepLanguage(language: string): void {
  try {
    localStorage.setItem(LANGUAGE_KEY, language)
  } catch {
    // Storage may be blocked; the choice then lasts until the page closes.
  }
}

/** Letters, digits and "-", as in `en` or `pt-BR`. */
export const isLanguageTag = (tag: string): boolean => /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(tag)
