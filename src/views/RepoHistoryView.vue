<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  checkout,
  fetchHistory,
  fetchPolicy,
  historyAuthors,
  lockOn,
  releaseLock,
  restoreRevision,
} from '../api/repos'
import { useRestore, withFrom } from '../state/restore.state'
import { useAction } from '../state/action.state'
import { useRefName } from '../state/branch.state'
import { useRefPicker } from '../state/ref-picker.state'
import { commitPath } from '../state/commit.state'
import { createAndSelect, useBranchDialog } from '../state/branch-dialog.state'
import { useHistoryCommitUnit } from '../state/capabilities.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import {
  asRange,
  authorOptions,
  filterQuery,
  rangeSince,
  type HistoryRange,
} from '../state/history-filters.state'
import type { Revision } from '@avalon-initiative/pyn-common-ui'
import type { HistoryPage } from '../types/repo.types'
import {
  PynBranchDialog,
  PynButton,
  PynHistory,
  PynViewNotice,
  blobPath,
  historyQuery,
  parentOf,
  treePath,
} from '@avalon-initiative/pyn-common-ui'

const context = inject(repoKey)!
const { target, permissions, frozen, branches, selectBranch, viewing, locks } = context
const session = inject(sessionKey, undefined)
const picker = useRefPicker(context)
const route = useRoute()
const router = useRouter()
const branch = useRefName()
const creatable = computed(
  () =>
    (viewing?.onBranch.value ?? true) &&
    canWrite(permissions.value.includes('checkin'), frozen.value),
)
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
  async () => {
    await load()
    await context.reloadLocks?.()
  },
)
// Only an exclusive path can be restored; its current version is the newest row, known while nothing filters rows out.
const modes = ref<Record<string, string>>({})
const unfiltered = computed(() => !filter.value && !author.value && range.value === 'all')
// A commit listing only some of its files hides the head of any path not listed by then.
const headOf = (p: string) => {
  const at = revisions.value.findIndex((r) => r.path === p)
  return at >= 0 && at < headsEnd.value ? revisions.value[at] : undefined
}
// The end of the newest such commit's rows.
const headsEnd = computed(() => {
  const rows = revisions.value
  const listed = new Map<string, number>()
  for (const r of rows) if (r.commit) listed.set(r.commit, (listed.get(r.commit) ?? 0) + 1)
  const capped = (commit?: string | null) =>
    !!commit && (fileCounts.value?.[commit] ?? 0) > listed.get(commit)!
  const first = rows.findIndex((r) => capped(r.commit))
  if (first < 0) return rows.length
  let end = first
  while (rows[end]?.commit === rows[first]!.commit) end++
  return end
})
const restorable = (rev: Revision) => {
  const head = headOf(rev.path)
  return (
    (viewing?.onBranch.value ?? true) &&
    canWrite(permissions.value.includes('restore'), frozen.value) &&
    unfiltered.value &&
    modes.value[rev.path] === 'exclusive' &&
    rev.id != null &&
    head?.id != null &&
    !head.deleted &&
    head.id !== rev.id &&
    !revisions.value.find((r) => r.id === rev.id && r.path === rev.path)?.deleted
  )
}
const restoreLock = (rev: Revision) => locks.value?.find((l) => l.path === rev.path) ?? null
const restore = (rev: Revision) => {
  const head = headOf(rev.path)
  if (head?.id != null && rev.id != null)
    void restoring.restore({
      path: rev.path,
      branch: branch.value,
      revision: rev.id,
      head: { id: head.id, commit: head.commit },
    })
}

async function loadModes(rows: HistoryPage['revisions']) {
  if (!permissions.value.includes('restore')) return
  const known = modes.value
  const paths = [...new Set(rows.map((r) => r.path))].filter((p) => !(p in known))
  for (let at = 0; at < paths.length; at += 20) {
    const chunk = paths.slice(at, at + 20)
    try {
      const policy = await fetchPolicy(target.value, chunk)
      for (const p of policy.paths ?? []) modes.value = { ...modes.value, [p.path]: p.mode }
    } catch {
      return
    }
  }
}
const dialog = useBranchDialog({
  create: (name, from, created) => createAndSelect(context, name, from, created),
})
const path = ref(String(route.query.path ?? ''))
const filter = ref(path.value ? '' : String(route.query.filter ?? ''))
const author = ref(path.value ? '' : String(route.query.author ?? ''))
const range = ref<HistoryRange>(path.value ? 'all' : asRange(route.query.range))
const authors = ref<string[] | null>(null)
const revisions = ref<HistoryPage['revisions']>([])
const cursor = ref<string | null>(null)
// Set only when pages are counted in commits.
const fileCounts = ref<Record<string, number>>()
const { busy, error, attempt } = useAction()
const loading = ref(true)
let seq = 0
// Fixed per first page so later pages share the same window.
let since: string | undefined
let unit: 'commit' | undefined

async function load(more = false) {
  const mine = ++seq
  if (!more) since = rangeSince(range.value)
  const ok = await attempt(async () => {
    if (!more) {
      const { supported, ready } = useHistoryCommitUnit()
      await ready
      if (mine !== seq) return
      unit = supported.value ? 'commit' : undefined
    }
    const page = await fetchHistory(target.value, {
      path: path.value,
      ref: branch.value,
      filter: filter.value,
      before: more ? cursor.value : null,
      ...(unit ? { unit, limit: 30 } : {}),
      ...(path.value ? {} : { author: author.value, since }),
    }).catch((e) => {
      if (mine === seq && viewing?.fail(e)) return null
      throw e
    })
    if (mine !== seq || !page) return
    viewing?.see(page.ref)
    revisions.value = more ? [...revisions.value, ...page.revisions] : page.revisions
    cursor.value = page.next_cursor
    const counts = unit
      ? Object.fromEntries((page.commits ?? []).map((c) => [c.id, c.revision_count ?? 0]))
      : undefined
    fileCounts.value = more && counts ? { ...fileCounts.value, ...counts } : counts
    void loadModes(page.revisions)
  })
  if (mine !== seq) return
  if (!ok && !more) {
    revisions.value = []
    cursor.value = null
    fileCounts.value = undefined
  }
  loading.value = false
}

// The author list is a convenience: without it the user filter is hidden.
const reloadHistory = async () => {
  restoring.clear()
  await load()
}

async function loadAuthors() {
  const on = branch.value
  try {
    const list = (await historyAuthors(target.value, on)).authors
    if (on === branch.value) authors.value = list
  } catch {
    if (on === branch.value) authors.value = null
  }
}

async function apply(
  nextPath: string,
  nextFilter: string,
  nextAuthor = author.value,
  nextRange = range.value,
) {
  path.value = nextPath
  filter.value = nextFilter
  author.value = nextAuthor
  range.value = nextRange
  loading.value = true
  await router.replace({
    query: {
      ...historyQuery(nextPath, nextFilter),
      ...(nextPath ? {} : filterQuery(nextAuthor, nextRange)),
      branch: branch.value,
    },
  })
  await load()
}

const viewedBranch = computed(() =>
  viewing?.onBranch.value === false
    ? undefined
    : (branch.value ?? branches?.value.find((b) => b.isDefault)?.name),
)

// A commit id never moves, unlike the branch or tag in view.
function browseHref(row: Revision) {
  // Versions without a revision number are told apart by commit.
  const rev = revisions.value.find(
    (r) => r.path === row.path && (row.id != null ? r.id === row.id : r.commit === row.commit),
  )
  if (!rev) return ''
  if (!path.value) return treePath(target.value, '', rev.commit)
  if (rev.deleted) return treePath(target.value, parentOf(path.value), rev.commit)
  return withFrom(blobPath(target.value, path.value, rev.commit), viewedBranch.value)
}

const commitHref = (commit: string) => commitPath(target.value, commit)

const users = computed(() =>
  path.value || !authors.value ? undefined : authorOptions(authors.value, author.value),
)

watch(path, restoring.clear)
watch(branch, () => {
  loading.value = true
  load()
  loadAuthors()
})

onMounted(() => {
  load()
  loadAuthors()
})
</script>

<template>
  <PynViewNotice v-if="restoring.stale.value" tone="warning" persistent>
    This file changed after this page loaded, so nothing was restored.
    <PynButton label="Reload" variant="secondary" @click="reloadHistory" />
  </PynViewNotice>
  <PynHistory
    title="History"
    :revisions="revisions"
    :branch="branch"
    v-bind="picker"
    :browse-href="browseHref"
    :commit-href="commitHref"
    :new-branch-button="creatable"
    :filter="filter"
    :path="path"
    :users="users"
    :user="author"
    :range="path ? undefined : range"
    :has-more="cursor !== null"
    :file-counts="fileCounts"
    :loading="loading"
    :busy="busy"
    :error="error"
    @filter="apply('', $event)"
    @clear-path="apply('', '')"
    @select-user="apply('', filter, $event)"
    @select-range="apply('', filter, author, $event)"
    :restorable="restorable"
    :restore-lock="restoreLock"
    :me="session?.user.value"
    :restoring="restoring.busy.value"
    :restore-error="restoring.error.value || undefined"
    :restore-error-for="restoring.failedFor.value"
    @restore="restore"
    @more="load(true)"
    @select-branch="(name, kind) => selectBranch?.(name, kind)"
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
