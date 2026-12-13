<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  checkout,
  fetchHistory,
  historyAuthors,
  lockOn,
  releaseLock,
  restoreRevision,
} from '../api/repos'
import { useRestore } from '../state/restore.state'
import { useAction } from '../state/action.state'
import { useRefName } from '../state/branch.state'
import { useRefPicker } from '../state/ref-picker.state'
import { commitPath } from '../state/commit.state'
import { createAndSelect, useBranchDialog } from '../state/branch-dialog.state'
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
  PynHistory,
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
    head: async (p) =>
      (await fetchHistory(target.value, { path: p, ref: branch.value, limit: 1 })).revisions[0],
    restore: (p, revision, head) =>
      restoreRevision(target.value, { path: p, revision, head, branch: branch.value }),
    lockOn: (p) => lockOn(target.value, p),
    checkout: (p, base) => checkout(target.value, p, base, branch.value),
    release: (p) => releaseLock(target.value, p),
  },
  () => load(),
)
// A path's newest listed row is its current version, unless a filter hides newer ones.
const restorable = (rev: Revision) =>
  (viewing?.onBranch.value ?? true) &&
  canWrite(permissions.value.includes('restore'), frozen.value) &&
  !revisions.value.find((r) => r.id === rev.id && r.path === rev.path)?.deleted &&
  (!!filter.value ||
    !!author.value ||
    range.value !== 'all' ||
    revisions.value.find((r) => r.path === rev.path)?.id !== rev.id)
const restoreLock = (rev: Revision) => locks.value?.find((l) => l.path === rev.path) ?? null
const dialog = useBranchDialog({
  create: (name, from) => createAndSelect(context, name, from),
})
const path = ref(String(route.query.path ?? ''))
const filter = ref(path.value ? '' : String(route.query.filter ?? ''))
const author = ref(path.value ? '' : String(route.query.author ?? ''))
const range = ref<HistoryRange>(path.value ? 'all' : asRange(route.query.range))
const authors = ref<string[] | null>(null)
const revisions = ref<HistoryPage['revisions']>([])
const cursor = ref<string | null>(null)
const { busy, error, attempt } = useAction()
const loading = ref(true)
let seq = 0
// Fixed per first page so later pages share the same window.
let since: string | undefined

async function load(more = false) {
  const mine = ++seq
  if (!more) since = rangeSince(range.value)
  const ok = await attempt(async () => {
    const page = await fetchHistory(target.value, {
      path: path.value,
      ref: branch.value,
      filter: filter.value,
      before: more ? cursor.value : null,
      ...(path.value ? {} : { author: author.value, since }),
    }).catch((e) => {
      if (mine === seq && viewing?.fail(e)) return null
      throw e
    })
    if (mine !== seq || !page) return
    viewing?.see(page.ref)
    revisions.value = more ? [...revisions.value, ...page.revisions] : page.revisions
    cursor.value = page.next_cursor
  })
  if (mine !== seq) return
  if (!ok && !more) {
    revisions.value = []
    cursor.value = null
  }
  loading.value = false
}

// The author list is a convenience: without it the user filter is hidden.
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

// A commit id never moves, unlike the branch or tag in view.
function browseHref(row: Revision) {
  const rev = revisions.value.find((r) => r.id === row.id && r.path === row.path)
  if (!rev) return ''
  if (!path.value) return treePath(target.value, '', rev.commit)
  if (rev.deleted) return treePath(target.value, parentOf(path.value), rev.commit)
  return blobPath(target.value, path.value, rev.commit)
}

const commitHref = (commit: string) => commitPath(target.value, commit)

const users = computed(() =>
  path.value || !authors.value ? undefined : authorOptions(authors.value, author.value),
)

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
    @restore="restoring.restore($event.path, $event.id)"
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
