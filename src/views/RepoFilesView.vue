<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ApiError } from '../api/client'
import { versionOf } from '../api/commit-subjects'
import {
  archiveHref,
  fetchContent,
  fetchFiles,
  fetchSummary,
  fetchTree,
  updateRepo,
} from '../api/repos'
import { useAction } from '../state/action.state'
import { canWrite } from '../state/freeze.state'
import { fileItems } from '../state/palette.state'
import { aboutRequest } from '../state/repo-about.state'
import { isRepoOwner } from '../state/repo-access.state'
import { refreshRepos } from '../state/session-data.state'
import { paletteKey, repoKey, sessionKey } from '../state/context.state'
import { useRefName } from '../state/branch.state'
import { useRefPicker } from '../state/ref-picker.state'
import { useHashScroll } from '../state/hash.state'
import { REFRESH_MS, useRefresh } from '../state/refresh.state'
import {
  blobPath,
  fileBody,
  folderParam,
  readmeEntry,
  VIEW_LIMIT,
  type ReadmeDoc,
  type RepoAboutValue,
  type RepoSummary,
  type TreeEntry,
  type TreeListing,
  PynViewError,
  PynBranchCompare,
  PynRepoLanding,
} from '@avalon-initiative/pyn-common-ui'

const context = inject(repoKey)!
const {
  target,
  repo,
  permissions,
  locks,
  lockCount,
  branches,
  selectBranch,
  viewing,
  tags,
  tagsLoading,
  tagsError,
  compare,
  starCount,
  watcherCount,
  org,
  frozen,
  reload,
  contributors,
  summaries,
} = context
const picker = useRefPicker(context)
const readSummary = async (b?: string) =>
  summaries
    ? summaries.get(b)
    : { value: await fetchSummary(target.value, undefined, b), reused: false }
const user = inject(sessionKey)!.user
const palette = inject(paletteKey, null)
const route = useRoute()
const origin = window.location.origin
const httpsUrl = computed(() => `${origin}/${target.value.owner}/${target.value.name}`)
const path = computed(() => folderParam(route.params.path))
const branch = useRefName()
const listing = ref<TreeListing | null>(null)
const summary = ref<RepoSummary | null>(null)
// The branch bar names summary.default_branch (on a branch, that branch).
const barSummary = computed(() =>
  summary.value
    ? {
        ...summary.value,
        ...(branch.value ? { default_branch: branch.value } : {}),
      }
    : null,
)
const missing = ref(false)
// Only the policy file so far: the quick setup stays beside the file list.
const policyOnly = computed(
  () =>
    !!listing.value &&
    !path.value &&
    !branch.value &&
    listing.value.entries.length > 0 &&
    listing.value.entries.every((e) => e.name === '.pyn'),
)
const readme = ref<ReadmeDoc | null>(null)
const now = ref(new Date())
const { error, attempt } = useAction()
// Same gate as the General settings page.
const canEditAbout = computed(() =>
  canWrite(isRepoOwner(target.value.owner, user.value, org.value), frozen.value),
)
const aboutEditing = ref(false)
const savingAbout = useAction()
watch(aboutEditing, (open) => {
  if (open) savingAbout.error.value = ''
})
let readmeKey: string | null = null

/** Reloads the README only when its path or commit changed; one that is not text shows nothing. */
async function loadReadme(entries: TreeEntry[], p: string) {
  const b = branch.value
  const found = readmeEntry(entries)
  const version = found && versionOf(found)
  if (!found || !version) {
    readme.value = null
    readmeKey = null
    return
  }
  const key = `${found.path}@${version}`
  if (key === readmeKey) return
  const body = fileBody(
    found.path,
    await fetchContent(target.value, found.path, VIEW_LIMIT, undefined, b),
  )
  if (p !== path.value || b !== branch.value) return
  readme.value =
    body.kind === 'markdown' || body.kind === 'code'
      ? { name: found.name, path: found.path, text: body.text }
      : null
  readmeKey = key
}

function refresh() {
  now.value = new Date()
  const p = path.value
  const b = branch.value
  return attempt(async () => {
    try {
      const [tree, { value: sum, reused }] = await Promise.all([
        fetchTree(target.value, p, b),
        readSummary(b),
      ])
      if (p !== path.value || b !== branch.value) return
      viewing?.see(tree.ref)
      listing.value = tree
      summary.value = sum
      if (!b) contributors?.see(sum.updated_at ?? null)
      // A kept summary never replaces locks read since.
      if (!reused || lockCount.value === undefined) {
        locks.value = sum.locks
        lockCount.value = sum.locks.length
      }
      missing.value = false
      await loadReadme(tree.entries, p)
    } catch (e) {
      if (viewing?.fail(e)) return
      if (!(e instanceof ApiError && e.code === 'path_not_found')) throw e
      listing.value = null
      readme.value = null
      readmeKey = null
      missing.value = true
      summary.value = (await readSummary(b)).value
    }
  })
}

const poll = useRefresh(refresh, { every: REFRESH_MS })

watch([path, branch], () => {
  listing.value = null
  readme.value = null
  readmeKey = null
  void poll.run()
})

useHashScroll(() => readme.value)

const saveAbout = (v: RepoAboutValue) =>
  savingAbout.attempt(async () => {
    await updateRepo(target.value, aboutRequest(v))
    aboutEditing.value = false
    void refreshRepos()
    await reload()
  })

function goToFile() {
  const t = target.value
  const b = branch.value
  palette?.showFiles(async () => fileItems(await fetchFiles(t, b), (p) => blobPath(t, p, b)))
}

/** A plain link: the server's 413 and 429 answers show as a failed download, not inline. */
function download() {
  const a = document.createElement('a')
  a.href = archiveHref(target.value, branch.value)
  a.download = ''
  a.click()
}

onMounted(() => {
  void poll.run()
  contributors?.load()
})
</script>

<template>
  <PynViewError v-if="error">{{ error }}</PynViewError>
  <PynRepoLanding
    v-if="repo"
    :repo="repo"
    :path="path"
    :branch="branch"
    :listing="listing"
    :policy-only="policyOnly"
    :summary="barSummary"
    v-bind="picker"
    :branch-count="branches?.length"
    :tag-count="tagsLoading || tagsError ? undefined : tags?.length"
    :https-url="permissions.includes('read') ? httpsUrl : undefined"
    :clone-command="`pyn clone ${httpsUrl}`"
    download-zip
    :readme="readme"
    :missing="missing"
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
    :commits="contributors?.commits.value"
    :commits-error="contributors?.error.value || undefined"
    :commits-truncated="contributors?.truncated.value"
    go-to-file
    @select="(name, kind) => selectBranch?.(name, kind)"
    @go-to-file="goToFile"
    @download="download"
    @about-save="saveAbout"
  >
    <template v-if="compare?.show.value" #compare>
      <PynBranchCompare v-bind="compare.props.value" @select="compare.open" />
    </template>
  </PynRepoLanding>
</template>
