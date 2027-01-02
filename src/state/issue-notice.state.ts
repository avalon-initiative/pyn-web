/** What of a new issue was not set, by the section that shows it. */
export type IssueNotice = Partial<Record<'milestone' | 'labels' | 'assignees', string>>

let pending: { key: string; notice: IssueNotice } | null = null

export const issueKey = (owner: string, name: string, number: number) =>
  [owner, name, number].join('/')

/** Failures to show once on the page of the issue they belong to. */
export const leaveNotice = (key: string, notice: IssueNotice) => (pending = { key, notice })

export function takeNotice(key: string): IssueNotice {
  const found = pending?.key === key ? pending.notice : {}
  pending = null
  return found
}
