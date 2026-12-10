<script setup lang="ts">
import {
  ACTIVITY_LIMIT,
  PynRepoInsights,
  PynViewError,
  commitActivitySince,
  type RepoSummary,
  type RepoUsage,
} from '@avalon-initiative/pyn-common-ui'
import { inject, onMounted, ref } from 'vue'
import { fetchSummary, listCommits } from '../api/repos'
import { getRepoUsage } from '../api/usage'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { readCommitWindow } from '../state/insights.state'
import { REFRESH_MS, useRefresh } from '../state/refresh.state'
import type { ServerCommit } from '../types/repo.types'

const COMMIT_PAGE = 200

const { target, repo, locks, lockCount } = inject(repoKey)!
const user = inject(sessionKey)!.user
const now = ref(new Date())

const summary = ref<RepoSummary | null>(null)
const reading = useAction()
const commits = ref<ServerCommit[] | null>(null)
const truncated = ref(false)
const history = useAction()
const usage = ref<RepoUsage | null>(null)
const storage = useAction()

const loadCommits = () =>
  history.attempt(async () => {
    const since = commitActivitySince(now.value)
    const found = await readCommitWindow((before) =>
      listCommits(target.value, { since, limit: COMMIT_PAGE, before }),
    )
    commits.value = found.commits
    truncated.value = found.truncated
  })

const loadUsage = () =>
  storage.attempt(async () => {
    usage.value = await getRepoUsage(target.value)
  })

// Commits and storage are read again only when the branch has moved.
function refresh() {
  now.value = new Date()
  return reading.attempt(async () => {
    const sum = await fetchSummary(target.value, ACTIVITY_LIMIT)
    const moved = !!summary.value && summary.value.updated_at !== sum.updated_at
    summary.value = sum
    locks.value = sum.locks
    lockCount.value = sum.locks.length
    if (moved) {
      void loadCommits()
      void loadUsage()
    }
  })
}

const poll = useRefresh(refresh, { every: REFRESH_MS })

onMounted(() => {
  void poll.run()
  void loadCommits()
  void loadUsage()
})
</script>

<template>
  <PynViewError v-if="summary && reading.error.value">{{ reading.error.value }}</PynViewError>
  <PynRepoInsights
    v-if="repo"
    :repo="repo"
    :summary="summary"
    :summary-error="summary ? undefined : reading.error.value || undefined"
    :commits="commits"
    :commits-error="history.error.value || undefined"
    :commits-truncated="truncated"
    :usage="usage"
    :usage-error="storage.error.value || undefined"
    :me="user"
    :now="now"
  />
</template>
