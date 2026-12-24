<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynButton,
  PynFileEditor,
  PynViewNotice,
  VIEW_LIMIT,
  blobPath,
  entryAt,
  folderParam,
  parentOf,
  repoPath,
  withBranch,
  type FileCommit,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { ApiError } from '../api/client'
import { baseCommitOf } from '../api/commit-subjects'
import { createPull, getReviewRule } from '../api/pulls'
import {
  checkin,
  checkout,
  takeOver,
  createBranch,
  deleteBranch,
  fetchContent,
  fetchTree,
  lockOn,
  previewPolicy,
  putObject,
  releaseLock,
  releaseLockOnUnload,
} from '../api/repos'
import { refParam, useRefName } from '../state/branch.state'
import { repoKey, sessionKey } from '../state/context.state'
import { useFileEdit } from '../state/file-edit.state'
import { unmergedText } from '../state/unmerged.state'
import { REFRESH_MS, useRefresh } from '../state/refresh.state'
import { refreshLockCount } from '../state/top-bar.state'

const DISCARD = 'Discard your unsaved changes?'

const context = inject(repoKey)!
const { target, repo, permissions, frozen, branches } = context
const user = inject(sessionKey)!.user
const route = useRoute()
const router = useRouter()
const path = computed(() => folderParam(route.params.path))
const branch = useRefName()
const now = ref(new Date())
useRefresh(async () => void (now.value = new Date()), { every: REFRESH_MS }).run()

function locksChanged() {
  void context.reloadLocks?.()
  void refreshLockCount()
}

// One edit, bound to the repository, path and branch it was opened with.
function start() {
  const t = target.value
  const p = path.value
  const b = branch.value
  return useFileEdit(
    {
      find: async () => {
        try {
          const listing = await fetchTree(t, parentOf(p), b)
          const kind = listing.ref?.kind
          const hit = entryAt(listing.entries, p)
          if (hit?.kind === 'folder') return { kind, folder: true, file: null }
          const own = listing.entries.find((e) => e.path === p)
          const fileMode = own?.file_mode ?? own?.last_change?.file_mode
          const commit = own ? baseCommitOf(own) : null
          if (!own || !fileMode || !commit) return { kind, file: null }
          const last = own.last_change
          return {
            kind,
            file: {
              // A revision of an older commit does not name what the file holds now.
              revision: last?.commit === commit ? last.id : null,
              commit,
              fileMode,
              mode: own.mode === 'exclusive' ? 'exclusive' : 'shared',
            },
          }
        } catch (e) {
          if (e instanceof ApiError && e.code === 'path_not_found') return { file: null }
          throw e
        }
      },
      read: ({ revision, commit }) =>
        revision != null
          ? fetchContent(t, p, VIEW_LIMIT, revision)
          : fetchContent(t, p, VIEW_LIMIT, undefined, commit ?? b),
      lockOn: () => lockOn(t, p),
      checkout: async (commit) => {
        const taken = await checkout(t, p, commit, b)
        locksChanged()
        return taken
      },
      takeOver: async (commit) => {
        const taken = await takeOver(t, p, { base: commit, branch: b })
        locksChanged()
        return taken
      },
      release: async () => {
        await releaseLock(t, p)
        locksChanged()
      },
      releaseOnUnload: () => releaseLockOnUnload(t, p),
      upload: (text) => putObject(t, text),
      checkin: async (body) => {
        await checkin(t, body)
        locksChanged()
      },
      createBranch: (name, from) => createBranch(t, name, from),
      deleteBranch: (name) => deleteBranch(t, name, true),
      createPull: async (pull) => (await createPull(t, pull)).number,
      preview: (text) => previewPolicy(t, text),
      requiredApprovals: async () => (await getReviewRule(t)).required_approvals,
    },
    {
      repo: `${t.owner}/${t.name}`,
      path: p,
      branch: b,
      defaultBranch: () => repo.value?.default_branch ?? '',
      permissions: () => permissions.value,
      frozen: () => frozen.value,
      restriction: () => repo.value?.restriction?.reason,
      me: () => user.value,
      now: () => new Date(),
    },
  )
}

const edit = shallowRef(start())
// Empty once the route is another page, so leaving does not start an edit of it.
const key = computed(() =>
  route.name === 'edit'
    ? JSON.stringify([target.value.owner, target.value.name, path.value, branch.value])
    : '',
)
watch(key, (next) => {
  if (!next) return
  const old = edit.value
  edit.value = start()
  // Closed first: opening the same file waits for its lock to go back.
  void old.close()
  void edit.value.open()
})

const branchNames = computed(() =>
  (branches?.value ?? []).map((b) => b.name).filter((n) => n !== edit.value.orphan),
)

const mayLeave = () => !edit.value.dirty || window.confirm(DISCARD)
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(
  (to, from) =>
    (to.path === from.path && refParam(to.query) === refParam(from.query)) || mayLeave(),
)

async function commit(c: FileCommit) {
  const session = edit.value
  const outcome = await session.commit(c)
  if (!outcome) return
  void context.reloadBranches?.()
  if (outcome.kind === 'pull') void context.reloadPulls?.()
  if (session !== edit.value || route.name !== 'edit') return
  const t = target.value
  if (outcome.kind === 'direct') return router.push(blobPath(t, session.path, session.branch))
  if (outcome.kind === 'pull') return router.push(repoPath(t, `pulls/${outcome.number}`))
  const query = { head: outcome.head, ...(session.branch ? { base: session.branch } : {}) }
  return router.push({ path: repoPath(t, 'pulls/new'), query })
}

// The editor has already confirmed dropping the edits.
async function cancel() {
  const session = edit.value
  session.discard()
  await session.close()
  await router.push(blobPath(target.value, session.path, session.branch))
}

function openPath(file: string) {
  window.open(withBranch(blobPath(target.value, file), branch.value), '_blank')
}

const hidden = () => edit.value.pageHidden()
const shown = () => edit.value.pageShown()
onMounted(() => {
  window.addEventListener('pagehide', hidden)
  window.addEventListener('pageshow', shown)
  void edit.value.open()
})
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', hidden)
  window.removeEventListener('pageshow', shown)
  void edit.value.close()
})
</script>

<template>
  <PynViewNotice
    v-if="edit.unmerged.length"
    title="Unmerged change on another branch"
    dismissible
    persistent
    :key="`unmerged-${edit.path}`"
    @dismiss="edit.unmerged = []"
  >
    <div v-for="c in edit.unmerged" :key="c.branch">{{ unmergedText(c, now) }}</div>
    <div>You hold the lock; this is a warning only.</div>
  </PynViewNotice>
  <PynViewNotice v-if="edit.agentLock" tone="warning" persistent>
    Your agent {{ edit.agentLock.agent }} holds the lock on this file.
    <PynButton label="Take over" variant="secondary" @click="edit.takeFromAgent" />
    <PynButton label="Release" variant="secondary" @click="edit.releaseAgentLock" />
  </PynViewNotice>
  <PynFileEditor
    :key="`${edit.path}@${edit.branch ?? ''}`"
    v-model:text="edit.text"
    :owner="target.owner"
    :name="target.name"
    :path="edit.path"
    :branch="edit.branchName"
    :dirty="edit.dirty"
    :loading="edit.loading"
    :load-error="edit.loadError || undefined"
    :busy="edit.busy"
    :readonly-reason="edit.readonlyReason"
    :mode="edit.mode"
    :lock="edit.lock"
    :locking="edit.locking"
    :me="user"
    :now="now"
    :direct-blocked="edit.directBlocked"
    can-branch
    :branches="branchNames"
    :branch-error="edit.branchError || undefined"
    :problem="edit.problem"
    :problems="edit.problems"
    :policy-preview="edit.policyPreview"
    :preview-loading="edit.previewLoading"
    :preview-error="edit.previewError || undefined"
    @commit="commit"
    @cancel="cancel"
    @take-lock="edit.takeLock"
    @reload="edit.open"
    @dismiss="edit.dismiss"
    @preview="edit.preview"
    @select-path="openPath"
  />
</template>
