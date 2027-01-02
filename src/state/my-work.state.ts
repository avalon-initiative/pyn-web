import { ref } from 'vue'
import { repoPath } from '@avalon-initiative/pyn-common-ui'
import type { MyIssueItem, MyPullItem } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { listMyIssues, listMyPulls } from '../api/mine'
import type { MineQuery } from '../api/mine'
import { toIssueSummary } from './issue.state'
import { toPullSummary } from './pull.state'
import type { Schemas } from '../api/schema'

// The server's totals of the person's open work; undefined until read.
export const myIssueTotal = ref<number>()
export const myPullTotal = ref<number>()
/** False once the server turns out to be too old to have these lists. */
export const myWorkSupported = ref<boolean>()

async function read<T>(request: Promise<T>): Promise<T> {
  try {
    const page = await request
    myWorkSupported.value = true
    return page
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) myWorkSupported.value = false
    throw e
  }
}

const toMyIssues = (page: Schemas['MyIssuePage']): MyIssueItem[] =>
  page.issues.map((i) => ({ owner: i.owner, name: i.name, issue: toIssueSummary(i.issue, i) }))

export async function myIssuesPage(query?: MineQuery) {
  const page = await read(listMyIssues(query))
  myIssueTotal.value = page.total
  return { items: toMyIssues(page), next: page.next_after }
}

/** Issues assigned to your teams and not to you; their total is not part of your own count. */
export async function myTeamIssuesPage(query?: MineQuery) {
  const page = await listMyIssues({ ...query, relation: 'team_assigned' })
  return { items: toMyIssues(page), next: page.next_after, total: page.total }
}

export async function myPullsPage(query?: MineQuery) {
  const page = await read(listMyPulls(query))
  myPullTotal.value = page.total
  const items: MyPullItem[] = page.pulls.map((p) => ({
    owner: p.owner,
    name: p.name,
    pull: toPullSummary(p.pull, repoPath(p, `pulls/${p.pull.number}`)),
  }))
  return { items, next: page.next_after }
}

/** Reads the sidebar's two counts; a failure keeps the last ones. */
export async function refreshWorkCounts() {
  await Promise.allSettled([myIssuesPage({ limit: 1 }), myPullsPage({ limit: 1 })])
}

export function resetMyWork() {
  myIssueTotal.value = undefined
  myPullTotal.value = undefined
  myWorkSupported.value = undefined
}
