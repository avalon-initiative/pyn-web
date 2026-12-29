import { repoPath } from '@avalon-initiative/pyn-common-ui'
import type { Milestone, NewMilestone, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'

type Wire = Schemas

export const milestoneHref = (target: RepoRef, number: number) =>
  repoPath(target, `milestones/${number}`)

export const toMilestone = (m: Wire['Milestone'], target: RepoRef): Milestone => ({
  number: m.number,
  title: m.title,
  description: m.description,
  state: m.state,
  dueOn: m.due_on,
  openCount: m.open_issues,
  closedCount: m.closed_issues,
  href: milestoneHref(target, m.number),
})

export const milestoneBody = (m: NewMilestone) => ({
  title: m.title,
  description: m.description,
  due_on: m.dueOn,
})
