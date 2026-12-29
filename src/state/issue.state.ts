import { repoPath } from '@avalon-initiative/pyn-common-ui'
import type {
  Issue,
  IssueEvent,
  IssueLabel,
  IssueSummary,
  IssueTimelineEntry,
  NewLabel,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'
import { milestoneHref } from './milestone.state'

type Wire = Schemas

const UNKNOWN_COLOR = '#cccccc'

export const toLabel = (l: Wire['IssueLabel']): IssueLabel => ({
  id: l.id,
  name: l.name,
  color: `#${l.color}`,
  description: l.description,
})

/** The server takes six hex digits without the `#`. */
export const labelBody = (l: NewLabel) => ({
  name: l.name,
  color: l.color.replace(/^#/, ''),
  description: l.description,
})

// The library names no `duplicate`; it is shown as not planned.
const toReason = (r: string | null | undefined) =>
  r == null ? null : r === 'completed' ? 'completed' : 'not_planned'

export const toIssueSummary = (i: Wire['IssueSummary'], target: RepoRef): IssueSummary => ({
  number: i.number,
  title: i.title,
  type: i.type,
  state: i.state,
  stateReason: toReason(i.state_reason),
  visibility: i.internal ? 'internal' : 'public',
  labels: i.labels.map(toLabel),
  author: i.author,
  assignees: i.assignees,
  milestone: i.milestone
    ? { ...i.milestone, href: milestoneHref(target, i.milestone.number) }
    : null,
  commentCount: i.comments,
  createdAt: i.created_at,
  updatedAt: i.updated_at,
  closedAt: i.closed_at,
  href: repoPath(target, `issues/${i.number}`),
})

export const toIssue = (i: Wire['Issue'], target: RepoRef): Issue => ({
  ...toIssueSummary(i, target),
  body: i.body,
})

function toEvent(e: Wire['IssueEvent'], labels: IssueLabel[]): IssueEvent {
  const base = { id: `e${e.id}`, kind: e.kind, actor: e.actor, at: e.at }
  if (e.kind === 'labeled' && e.to)
    return {
      ...base,
      label: labels.find((l) => l.name === e.to) ?? { id: 0, name: e.to, color: UNKNOWN_COLOR },
    }
  if (e.kind === 'assigned') return { ...base, assignee: e.subject ?? undefined }
  if (e.kind === 'closed') return { ...base, reason: toReason(e.to) }
  if (e.kind === 'retitled') return { ...base, from: e.from ?? '', to: e.to ?? '' }
  return base
}

/** Comments and events in one list, oldest first. */
export function toTimeline(
  comments: Wire['IssueComment'][],
  events: Wire['IssueEvent'][],
  labels: IssueLabel[],
): IssueTimelineEntry[] {
  const entries: [string, IssueTimelineEntry][] = [
    ...events.map((e): [string, IssueTimelineEntry] => [e.at, toEvent(e, labels)]),
    ...comments.map((c): [string, IssueTimelineEntry] => [
      c.created_at,
      {
        id: `c${c.id}`,
        author: c.author,
        body: c.body,
        createdAt: c.created_at,
        editedAt: c.edited_at,
        visibility: c.internal ? 'internal' : 'public',
      },
    ]),
  ]
  return entries.sort((a, b) => Date.parse(a[0]) - Date.parse(b[0])).map(([, entry]) => entry)
}

export const commentId = (entryId: string) => Number(entryId.slice(1))

/** Every page of a list the server cursors by number. */
export async function allPages<T>(
  read: (after?: number) => Promise<{ items: T[]; next: number | null }>,
): Promise<T[]> {
  const all: T[] = []
  let after: number | undefined
  for (;;) {
    const page = await read(after)
    all.push(...page.items)
    if (page.next == null || page.next === after) return all
    after = page.next
  }
}

/** Title, author or `#N` containing the typed text. */
export function searchIssues(issues: IssueSummary[], query: string): IssueSummary[] {
  const q = query.trim().toLowerCase()
  if (!q) return issues
  return issues.filter((i) =>
    [i.title, i.author.user, `#${i.number}`].some((v) => v.toLowerCase().includes(q)),
  )
}
