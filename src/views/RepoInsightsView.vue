<script setup lang="ts">
import {
  PynRepoInsights,
  PynViewError,
  commitActivitySince,
  type RepoAboutValue,
  type RepoSummary,
  type RepoUsage,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { fetchSummary, listCommits, updateRepo } from '../api/repos'
import { getRepoUsage } from '../api/usage'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { readCommitWindow } from '../state/insights.state'
import { REFRESH_MS, useRefresh } from '../state/refresh.state'
import { aboutRequest } from '../state/repo-about.state'
import { isRepoOwner } from '../state/repo-access.state'
import { refreshRepos } from '../state/session-data.state'
import type { ServerCommit } from '../types/repo.types'

const ACTIVITY = 10
const COMMIT_PAGE = 200

const { target, repo, locks, lockCount, starCount, watcherCount, org, frozen, reload } =
  inject(repoKey)!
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
    const sum = await fetchSummary(target.value, ACTIVITY)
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

// Same gate as the General settings page.
const canEditAbout = computed(() =>
  canWrite(isRepoOwner(target.value.owner, user.value, org.value), frozen.value),
)
const aboutEditing = ref(false)
const savingAbout = useAction()
watch(aboutEditing, (open) => {
  if (open) savingAbout.error.value = ''
})

const saveAbout = (v: RepoAboutValue) =>
  savingAbout.attempt(async () => {
    await updateRepo(target.value, aboutRequest(v))
    aboutEditing.value = false
    void refreshRepos()
    await reload()
  })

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
    :about="{
      description: repo.description,
      links: repo.links,
      topics: repo.topics,
      stars: starCount,
      watching: watcherCount,
      forks: repo.fork_count,
      languages: repo.languages,
      canEdit: canEditAbout,
    }"
    v-model:about-editing="aboutEditing"
    :about-busy="savingAbout.busy.value"
    :about-error="savingAbout.error.value || undefined"
    @about-save="saveAbout"
  />
</template>
