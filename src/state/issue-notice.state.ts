let pending: { key: string; message: string } | null = null

export const issueKey = (owner: string, name: string, number: number) =>
  [owner, name, number].join('/')

/** A failure to show once on the page of the issue it belongs to. */
export const leaveNotice = (key: string, message: string) => (pending = { key, message })

export function takeNotice(key: string): string {
  const found = pending?.key === key ? pending.message : ''
  pending = null
  return found
}
