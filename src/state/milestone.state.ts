import { formatDate, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { Milestone, NewMilestone, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'
import type { Translate } from '../types/i18n.types'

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

/** State, due date (overdue only while open) and progress in one line. */
export function milestoneSummary(m: Milestone, t: Translate, now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
  // A date without a time; UTC keeps it the same day everywhere.
  const date = m.dueOn ? formatDate(m.dueOn, 'UTC') : ''
  const due = !m.dueOn
    ? t('milestoneViews.noDue')
    : m.state === 'open' && m.dueOn < today
      ? t('milestoneViews.overdue', { date })
      : t('milestoneViews.due', { date })
  const total = m.openCount + m.closedCount
  const progress = t('milestoneViews.progress', {
    percent: total ? Math.floor((m.closedCount / total) * 100) : 0,
    open: m.openCount,
    closed: m.closedCount,
  })
  const state = m.state === 'open' ? t('milestoneViews.open') : t('milestoneViews.closed')
  return [state, due, progress].join(' · ')
}
