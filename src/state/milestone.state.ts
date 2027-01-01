import { orgPath, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { Milestone, NewMilestone, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'

type Wire = Schemas

/** An organization's milestone is numbered apart from the repository's and has its own page. */
export const milestoneHref = (target: RepoRef, m: { number: number; scope?: string }) =>
  m.scope === 'organization'
    ? orgPath(target.owner, `milestones/${m.number}`)
    : repoPath(target, `milestones/${m.number}`)

export const toMilestone = (m: Wire['Milestone'], href: (number: number) => string): Milestone => ({
  number: m.number,
  ...(m.scope === 'organization' && { scope: 'organization' as const }),
  title: m.title,
  description: m.description,
  state: m.state,
  dueOn: m.due_on,
  openCount: m.open_issues,
  closedCount: m.closed_issues,
  href: href(m.number),
})

export const milestoneBody = (m: NewMilestone) => ({
  title: m.title,
  description: m.description,
  due_on: m.dueOn,
})
