type Cursor = { next_after?: string | null; next_before?: string | null }

/** Fetches page after page until the server sends no cursor and joins their items. */
export async function everyPage<P extends Cursor, T>(
  page: (cursor?: string) => Promise<P>,
  items: (p: P) => T[],
): Promise<T[]> {
  const all: T[] = []
  let cursor: string | undefined
  do {
    const p = await page(cursor)
    all.push(...items(p))
    cursor = (p.next_after ?? p.next_before) || undefined
  } while (cursor)
  return all
}
