type Cursor = { next_after?: string | null; next_before?: string | null }

/** Fetches page after page until the server sends no cursor and joins their items.
 *  A cursor seen before ends the walk, so a server that repeats one cannot loop it forever. */
export async function everyPage<P extends Cursor, T>(
  page: (cursor?: string) => Promise<P>,
  items: (p: P) => T[],
): Promise<T[]> {
  const all: T[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  do {
    const p = await page(cursor)
    all.push(...items(p))
    cursor = (p.next_after ?? p.next_before) || undefined
    if (cursor && seen.has(cursor)) break
    if (cursor) seen.add(cursor)
  } while (cursor)
  return all
}
