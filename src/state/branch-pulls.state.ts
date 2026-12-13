import { repoPath } from '@avalon-initiative/pyn-common-ui'
import type { BranchListItem, RepoRef } from '@avalon-initiative/pyn-common-ui'
import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import { listPulls } from '../api/pulls'
import type { ServerPullSummary } from '../types/pull.types'

type BranchPull = NonNullable<BranchListItem['pull']>

const PAGE = 100
const MAX_PAGES = 3

/** The newest pull request of each head branch; the list is newest first, so the first one seen wins. */
export function newestByHead(pulls: ServerPullSummary[], target: RepoRef): Map<string, BranchPull> {
  const out = new Map<string, BranchPull>()
  for (const p of pulls) {
    if (out.has(p.head)) continue
    out.set(p.head, {
      number: p.number,
      state: p.state,
      draft: p.draft,
      href: repoPath(target, `pulls/${p.number}`),
    })
  }
  return out
}

/** Pull requests for the branch list, read in a few pages of the repository's list, not one request per branch. */
export function useBranchPulls(target: Ref<RepoRef>) {
  const byHead = ref(new Map<string, BranchPull>())
  let seq = 0

  async function load() {
    const mine = ++seq
    const t = target.value
    const all: ServerPullSummary[] = []
    try {
      let before: number | undefined
      for (let i = 0; i < MAX_PAGES; i++) {
        const page = await listPulls(t, { limit: PAGE, before })
        all.push(...page.pulls)
        before = page.next_before ?? undefined
        if (before === undefined) break
      }
    } catch {
      // The column is left out when the pull requests cannot be read.
    }
    if (mine === seq) byHead.value = newestByHead(all, t)
  }

  watch(target, load, { immediate: true })
  return { byHead, reload: load }
}
