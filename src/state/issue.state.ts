import { repoPath, teamPath } from '@avalon-initiative/pyn-common-ui'
import type {
  Issue,
  IssueEvent,
  IssueLabel,
  IssueSummary,
  IssueTeam,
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

export const toTeam = (t: Wire['IssueTeam'], org: string): IssueTeam => ({
  ...t,
  href: teamPath(org, t.slug),
})

const visibilityOf = (internal: boolean) => (internal ? 'internal' : 'public')

export const toIssueSummary = (i: Wire['IssueSummary'], target: RepoRef): IssueSummary => ({
  number: i.number,
  title: i.title,
  type: i.type,
  state: i.state,
  stateReason: i.state_reason ?? null,
  visibility: visibilityOf(i.internal),
  labels: i.labels.map(toLabel),
  author: i.author,
  assignees: i.assignees,
  teamAssignees: i.team_assignees?.map((t) => toTeam(t, target.owner)),
  milestone: i.milestone ? { ...i.milestone, href: milestoneHref(target, i.milestone) } : null,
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
  const name = e.kind === 'labeled' ? e.to : e.kind === 'unlabeled' ? e.from : null
  return {
    id: `e${e.id}`,
    kind: e.kind,
    actor: e.actor,
    at: e.at,
    from: e.from,
    to: e.to,
    visibility: visibilityOf(e.internal),
    label: name
      ? (labels.find((l) => l.name === name) ?? { id: 0, name, color: UNKNOWN_COLOR })
      : undefined,
    assignee: e.subject ?? undefined,
    reason: e.kind === 'closed' ? (e.to as Wire['IssueCloseReason']) : undefined,
  }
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
        visibility: visibilityOf(c.internal),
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
