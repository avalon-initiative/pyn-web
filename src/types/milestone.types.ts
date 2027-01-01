import type { Schemas } from '../api/schema'

type Wire = Schemas
type Milestone = Promise<Wire['Milestone']>

/** The milestones of one repository or organization. */
export interface MilestoneSource {
  href(number: number): string
  list(state: Wire['IssueState'], after?: string, limit?: number): Promise<Wire['MilestonePage']>
  get(number: number): Milestone
  create(body: Wire['CreateMilestone']): Milestone
  update(number: number, body: Wire['UpdateMilestone']): Milestone
  remove(number: number): Promise<void>
}
