<script setup lang="ts">
import { PynBranchDialog, PynBranchesPage, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { BranchListItem, BranchView } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref } from 'vue'
import { useRoute } from 'vue-router'
import { createBranch, deleteBranch, renameBranch } from '../api/repos'
import { useAction } from '../state/action.state'
import { pullForBranch, useBranchPulls } from '../state/branch-pulls.state'
import { useBranchDialog } from '../state/branch-dialog.state'
import { useBranchList } from '../state/branch-list.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import type { Branch } from '../types/repo.types'

const { target, permissions, frozen, reloadBranches } = inject(repoKey)!
const session = inject(sessionKey, undefined)
const route = useRoute()
const query = ref('')
const VIEWS: BranchView[] = ['yours', 'active', 'stale', 'all']
const view = computed<BranchView>(() => VIEWS.find((v) => v === route.query.view) ?? 'branches')
const base = computed(() => repoPath(target.value, 'branches'))
const hrefs = computed(() => ({
  branches: base.value,
  ...Object.fromEntries(VIEWS.map((v) => [v, `${base.value}?view=${v}`])),
}))
const writable = computed(() => canWrite(permissions.value.includes('checkin'), frozen.value))
const list = useBranchList(target, view)
const branches = list.items
const pulls = useBranchPulls(target)
const { error, attempt } = useAction()
const loading = computed(() => !list.loaded.value && !list.error.value)

const items = computed<BranchListItem[]>(() =>
  branches.value.map((b) => {
    const href = repoPath(target.value, '', b.default ? undefined : b.name)
    return {
      name: b.name,
      isDefault: b.default,
      updatedAt: b.updated_at,
      updatedBy: b.updated_by ? { username: b.updated_by } : undefined,
      href,
      pull: pullForBranch(pulls.byHead.value.get(b.name), b.updated_at),
      ...(b.default
        ? {}
        : { compareHref: href, ahead: b.ahead, behind: b.behind, countsCapped: b.counts_capped }),
    }
  }),
)

const names = (keep: (b: Branch) => boolean | undefined) =>
  branches.value.filter(keep).map((b) => b.name)
// Nothing is yours without a sign-in, so that view stays hidden.
const yours = computed(() => (session?.user.value ? names((b) => b.yours) : undefined))

async function reload() {
  await Promise.all([list.refresh(), pulls.reload()])
  await reloadBranches?.()
}

const dialog = useBranchDialog({
  create: async (name, from, created) => {
    await createBranch(target.value, name, from)
    created()
    await reload()
  },
  remove: async (name, force) => {
    await deleteBranch(target.value, name, force)
    await reload()
  },
})

function rename(name: string, newName: string) {
  void attempt(async () => {
    await renameBranch(target.value, name, newName)
    await reload()
  })
}
</script>

<template>
  <PynBranchesPage
    v-model:query="query"
    :branches="items"
    :view="view"
    :hrefs="hrefs"
    :yours="yours"
    :active="names((b) => b.active)"
    :stale="names((b) => b.stale)"
    :can-create="writable"
    :can-delete="writable"
    :can-rename="writable"
    :loading="loading"
    :error="error || list.error.value || undefined"
    :has-more="!!list.next.value"
    :busy="list.busy.value"
    :default-branch="branches.find((b) => b.default)?.name"
    @more="list.more"
    @new-branch="dialog.openCreate()"
    @delete="dialog.openDelete"
    @rename="rename"
  />
  <PynBranchDialog
    :open="dialog.open.value"
    :mode="dialog.mode.value"
    :name="dialog.name.value"
    :from="dialog.from.value"
    :branches="items"
    :unmerged="dialog.unmerged.value"
    :busy="dialog.busy.value"
    :error="dialog.error.value || undefined"
    @close="dialog.close"
    @create="dialog.create"
    @delete="dialog.remove"
  />
</template>
