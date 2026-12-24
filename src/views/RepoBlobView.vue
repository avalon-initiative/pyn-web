<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '../api/client'
import { baseCommitOf, versionOf } from '../api/commit-subjects'
import {
  checkout,
  fetchContent,
  fetchFiles,
  fetchPolicy,
  fetchHistory,
  fetchTree,
  lockOn,
  releaseLock,
  renewLocks,
  repoLockSummary,
  restoreRevision,
} from '../api/repos'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { lockUsage, tryRenew } from '../state/my-locks.state'
import { useRestore } from '../state/restore.state'
import { useRefName } from '../state/branch.state'
import { useRefPicker } from '../state/ref-picker.state'
import { createAndSelect, useBranchDialog } from '../state/branch-dialog.state'
import { useHashScroll } from '../state/hash.state'
import { REFRESH_MS, useRefresh } from '../state/refresh.state'
import { toggled } from '../state/file-tree.state'
import { useFileSearch } from '../state/file-search.state'
import { refreshLockCount } from '../state/top-bar.state'
import { isFile } from '../state/palette.state'
import { EDIT_POLICY, POLICY_PATH, ruleLine } from '../state/policy.state'
import { unmergedText } from '../state/unmerged.state'
import type { UnmergedChange } from '../types/lock.types'
import { SYMLINK_MODE } from '../state/file-edit.state'
import {
  PynBranchDialog,
  PynButton,
  PynFileView,
  PynViewAction,
  PynViewNotice,
  PynViewSummary,
  ancestorFolders,
  contentUrl,
  entryAt,
  fileBody,
  fileKind,
  folderParam,
  lineHash,
  blobPath,
  encodeSegments,
  parentOf,
  parseLineHash,
  repoPath,
  treePath,
  withBranch,
  VIEW_LIMIT,
  type FileBody,
  type LineRange,
  type TreeEntry,
  PynViewError,
} from '@avalon-initiative/pyn-common-ui'

const context = inject(repoKey)!
const { target, repo, locks, lockCount, permissions, frozen, branches, selectBranch, viewing } =
  context
const picker = useRefPicker(context)
const user = inject(sessionKey)!.user
const route = useRoute()
const router = useRouter()
const path = computed(() => folderParam(route.params.path))
const branch = useRefName()
const entry = ref<TreeEntry | null>(null)
// The commit of the entry's last change, the base a lock names; the library's entry type omits it.
const baseCommit = ref<string | undefined>()
const fileMode = ref<string | undefined>()
const body = ref<FileBody | null>(null)
const missing = ref(false)
const rule = ref('')
const pathMode = ref('')
const policyWarning = ref('')
const lines = computed(() => parseLineHash(route.hash))
const now = ref(new Date())
// Other branches the server named when the lock was taken here.
const unmerged = ref<UnmergedChange[]>([])
const { error, attempt } = useAction()
// Children by folder path ('' is the root); the panel gets them flattened.
const loaded = ref<Record<string, TreeEntry[]>>({})
const expanded = ref<string[]>([])
const treeLoading = ref<string[]>([])
const tree = computed(() => Object.values(loaded.value).flat())
const {
  files,
  loading: filesLoading,
  error: filesError,
  search,
} = useFileSearch(
  async () => (await fetchFiles(target.value, branch.value)).filter(isFile).map((f) => f.path),
  [() => target.value.owner, () => target.value.name, branch],
)
// A tag or a commit is read-only: no locking, releasing or branching from the picker.
const onBranch = computed(() => viewing?.onBranch.value ?? true)
const creatable = computed(
  () => onBranch.value && canWrite(permissions.value.includes('checkin'), frozen.value),
)
const lockable = computed(
  () => onBranch.value && canWrite(permissions.value.includes('lock'), frozen.value),
)
// Giving a lock up stays possible while the owner is frozen.
const releasable = computed(() => onBranch.value && permissions.value.includes('lock'))
const editable = computed(
  () =>
    creatable.value &&
    !repo.value?.restriction &&
    // Unknown without a revision: a commit would drop the executable bit or overwrite a link.
    !!fileMode.value &&
    fileMode.value !== SYMLINK_MODE &&
    (path.value !== POLICY_PATH || permissions.value.includes(EDIT_POLICY)) &&
    (entry.value?.mode !== 'exclusive' || permissions.value.includes('lock')),
)
const policyFile = computed(() => path.value === POLICY_PATH)
const editHref = computed(() =>
  withBranch(`${repoPath(target.value, 'edit')}/${encodeSegments(path.value)}`, branch.value),
)
const lockLimit = computed(() =>
  lockUsage(
    repo.value?.max_locks_per_user,
    locks.value,
    user.value,
    now.value,
    (p) => blobPath(target.value, p),
    `${repoPath(target.value, 'locks')}?view=mine`,
  ),
)
let loadedCommit: string | null = null
let rulePath: string | null = null

async function bodyFor(p: string, e: TreeEntry, b?: string): Promise<FileBody> {
  if (!e.last_change) return { kind: 'none' }
  if (fileKind(p) === 'image') {
    return { kind: 'image', src: contentUrl(target.value, p, undefined, b) }
  }
  return fileBody(p, await fetchContent(target.value, p, VIEW_LIMIT, undefined, b))
}

// The rule line is a convenience: a failed read shows none.
async function loadRule(p: string) {
  try {
    const { paths, warning } = await fetchPolicy(target.value, [p])
    if (p !== path.value) return
    rule.value = ruleLine(paths?.[0])
    pathMode.value = paths?.[0]?.mode ?? ''
    policyWarning.value = (p === POLICY_PATH && warning) || ''
  } catch {
    if (p === path.value) {
      rule.value = ''
      pathMode.value = ''
    }
  }
}

// Another open folder that fails to read keeps what it had: the file itself does not depend on it.
async function loadFolder(folder: string, b?: string) {
  const listing = await fetchTree(target.value, folder, b)
  if (b === branch.value) {
    loaded.value = { ...loaded.value, [folder]: listing.entries }
    viewing?.see(listing.ref)
  }
  return listing
}

// A tick rereads only the file's folder; the tree panel's other folders load when first shown.
function refresh() {
  now.value = new Date()
  const p = path.value
  const b = branch.value
  expanded.value = [...new Set([...expanded.value, ...ancestorFolders(p)])]
  const parent = parentOf(p)
  const others = ['', ...expanded.value].filter((f) => f !== parent && !loaded.value[f])
  void Promise.allSettled(others.map((f) => loadFolder(f, b)))
  return attempt(async () => {
    let found: TreeEntry | undefined
    let commit: string | undefined
    let modeBits: string | undefined
    try {
      const tree = await loadFolder(parent, b)
      const hit = entryAt(tree.entries, p)
      if (hit?.kind === 'folder') {
        if (p === path.value) await router.replace(treePath(target.value, p, b))
        return
      }
      found = hit ?? undefined
      const own = tree.entries.find((e) => e === hit)
      commit = (own && baseCommitOf(own)) ?? undefined
      modeBits = own?.file_mode ?? own?.last_change?.file_mode
    } catch (e) {
      if (viewing?.fail(e)) return
      if (!(e instanceof ApiError && e.code === 'path_not_found')) throw e
    }
    if (p !== path.value || b !== branch.value) return
    missing.value = !found
    entry.value = found ?? null
    baseCommit.value = commit
    fileMode.value = modeBits
    if (!found) return
    if (rulePath !== p) {
      rulePath = p
      void loadRule(p)
    }
    const version = versionOf(found)
    if (body.value && version === loadedCommit) return
    const next = await bodyFor(p, found, b)
    if (p !== path.value || b !== branch.value) return
    body.value = next
    loadedCommit = version
  })
}

const poll = useRefresh(refresh, { every: REFRESH_MS })

watch(branch, () => {
  loaded.value = {}
})

watch([path, branch], () => {
  entry.value = null
  baseCommit.value = undefined
  fileMode.value = undefined
  body.value = null
  missing.value = false
  rule.value = ''
  pathMode.value = ''
  policyWarning.value = ''
  unmerged.value = []
  rulePath = null
  loadedCommit = null
  void poll.run()
})

// Rereads the one lock on `p` and the count, leaving the rest of the shared list as it was.
async function syncLock(p: string) {
  try {
    const [now, summary] = await Promise.all([
      lockOn(target.value, p),
      repoLockSummary(target.value),
    ])
    locks.value = [...(locks.value ?? []).filter((l) => l.path !== p), ...(now ? [now] : [])]
    lockCount.value = summary.live
  } catch {
    // The strip catches up on the next visit.
  }
}

// Rereads the file and its lock even when the change is refused.
const changeLock = (change: () => Promise<unknown>) =>
  attempt(async () => {
    try {
      await change()
    } finally {
      await poll.run()
      await syncLock(path.value)
      void refreshLockCount()
    }
  })

const lock = (takeOver = false) =>
  changeLock(async () => {
    const p = path.value
    const b = branch.value
    const taken = await checkout(target.value, p, baseCommit.value, b, takeOver)
    if (p === path.value && b === branch.value) unmerged.value = taken.unmerged_changes ?? []
  })

const release = () =>
  changeLock(async () => {
    await releaseLock(target.value, path.value)
    unmerged.value = []
  })

const renewing = ref(false)
const renew = async () => {
  const p = path.value
  renewing.value = true
  const message = await tryRenew(p, () => renewLocks(target.value, [p])).finally(async () => {
    renewing.value = false
    await poll.run()
    await syncLock(p)
    void refreshLockCount()
  })
  error.value = message ?? ''
}

// A commit's version replaces the current one on the branch the person came from.
const from = computed(() => {
  const q = route.query.from
  return (Array.isArray(q) ? q[0] : q) || undefined
})
const head = ref<{ id: number | null; commit?: string | null; deleted?: boolean } | null>(null)
async function loadHead() {
  const p = path.value
  const b = from.value
  head.value = null
  if (!b || viewing?.kind.value !== 'commit') return
  try {
    const row = (await fetchHistory(target.value, { path: p, ref: b, limit: 1 })).revisions[0]
    if (p === path.value && b === from.value) head.value = row ?? null
  } catch {
    // Without the current version, restore is not offered.
  }
}
watch([path, from, () => viewing?.kind.value], loadHead, { immediate: true })

const restoring = useRestore(
  {
    restore: (r) =>
      restoreRevision(target.value, {
        path: r.path,
        revision: r.revision,
        head: r.head.id,
        branch: r.branch,
      }),
    lockOn: (p) => lockOn(target.value, p),
    checkout: (r) => checkout(target.value, r.path, r.head.commit, r.branch),
    release: (p) => releaseLock(target.value, p),
  },
  async (r) => {
    void refreshLockCount()
    await context.reloadLocks?.()
    if (path.value !== r.path || from.value !== r.branch) return
    await router.push(blobPath(target.value, r.path, r.branch))
    await poll.run()
    await syncLock(r.path)
  },
)
watch(path, restoring.clear)
const restorable = computed(
  () =>
    viewing?.kind.value === 'commit' &&
    !!from.value &&
    canWrite(permissions.value.includes('restore'), frozen.value) &&
    pathMode.value === 'exclusive' &&
    !!entry.value?.last_change &&
    entry.value.last_change.id != null &&
    head.value?.id != null &&
    !head.value.deleted &&
    head.value.id !== entry.value.last_change.id,
)
const restore = () => {
  const id = entry.value?.last_change?.id
  const current = head.value?.id
  if (id == null || current == null || !from.value) return
  void restoring.restore({
    path: path.value,
    branch: from.value,
    revision: id,
    head: { id: current, commit: head.value?.commit },
  })
}
const reloadRestore = async () => {
  restoring.clear()
  await loadHead()
}

const toggleFolder = (folder: string) =>
  attempt(async () => {
    expanded.value = toggled(expanded.value, folder)
    if (!expanded.value.includes(folder) || loaded.value[folder]) return
    treeLoading.value = [...treeLoading.value, folder]
    try {
      await loadFolder(folder, branch.value)
    } finally {
      treeLoading.value = treeLoading.value.filter((f) => f !== folder)
    }
  })

const open = (file: string) => router.push(blobPath(target.value, file, branch.value))

const create = (name: string) => attempt(() => createAndSelect(context, name, branch.value))

const dialog = useBranchDialog({
  create: (name, from, created) => createAndSelect(context, name, from, created),
})

const selectLines = (r: LineRange) => router.push({ hash: lineHash(r) })
useHashScroll(() => body.value)

onMounted(() => void poll.run())
</script>

<template>
  <PynViewError v-if="error">{{ error }}</PynViewError>
  <PynViewSummary v-if="policyWarning" data-policy-warning>{{ policyWarning }}</PynViewSummary>
  <PynViewSummary v-if="missing && policyFile" data-no-policy>
    This repository has no policy file yet.
    <PynViewAction v-if="creatable && permissions.includes(EDIT_POLICY)" :href="editHref" primary>
      Create the policy file
    </PynViewAction>
  </PynViewSummary>
  <PynViewNotice
    v-if="unmerged.length"
    title="Unmerged change on another branch"
    dismissible
    persistent
    @dismiss="unmerged = []"
  >
    <div v-for="c in unmerged" :key="c.branch">{{ unmergedText(c, now) }}</div>
    <div>You hold the lock; this is a warning only.</div>
  </PynViewNotice>
  <PynViewNotice v-if="restoring.stale.value" tone="warning" persistent>
    This file changed after this page loaded, so nothing was restored.
    <PynButton label="Reload" variant="secondary" @click="reloadRestore" />
  </PynViewNotice>
  <PynFileView
    :owner="target.owner"
    :name="target.name"
    :path="path"
    :branch="branch"
    :entry="entry"
    :body="body"
    :missing="missing"
    :note="rule || undefined"
    :me="user"
    :now="now"
    :lines="lines"
    :lockable="lockable"
    :releasable="releasable"
    :renewable="releasable"
    :renewing="renewing"
    :editable="editable"
    :lock-limit="lockLimit"
    :tree="tree"
    :expanded="expanded"
    :tree-loading="treeLoading"
    :files="files"
    :files-loading="filesLoading"
    :files-error="filesError || undefined"
    v-bind="picker"
    :creatable="creatable"
    :new-branch-button="creatable"
    @select-lines="selectLines"
    :takeable="lockable"
    @lock="lock()"
    @take-over="lock(true)"
    :restorable="restorable"
    :version="restorable ? `${branch?.slice(0, 7)} onto ${from}` : undefined"
    :restoring="restoring.busy.value"
    :restore-error="restoring.error.value || undefined"
    @restore="restore"
    @release="release"
    @renew="renew"
    @edit="router.push(editHref)"
    @toggle-folder="toggleFolder"
    @search="search"
    @open="open"
    @select-branch="(name, kind) => selectBranch?.(name, kind)"
    @create-branch="create"
    @new-branch="dialog.openCreate(branch)"
  />
  <PynBranchDialog
    :open="dialog.open.value"
    mode="create"
    :from="dialog.from.value"
    :branches="branches ?? []"
    :busy="dialog.busy.value"
    :error="dialog.error.value || undefined"
    @close="dialog.close"
    @create="dialog.create"
  />
</template>
