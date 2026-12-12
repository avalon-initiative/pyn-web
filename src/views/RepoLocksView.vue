<script setup lang="ts">
import { PynLocksPage, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { LockInfo, LockListItem, LockView } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { forceUnlock, releaseLock, renewLocks } from '../api/repos'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useRepoLocks } from '../state/lock-list.state'
import { releaseEach, renewOne } from '../state/my-locks.state'
import { refreshLockCount } from '../state/top-bar.state'

const VIEWS: LockView[] = ['all', 'mine', 'expiring', 'stale']

const { target, repo, permissions, frozen, reloadLocks } = inject(repoKey)!
const me = inject(sessionKey)!.user
const route = useRoute()
const query = ref('')
const failures = ref<Record<string, string>>({})
const { busy, error, attempt } = useAction()
const canForce = computed(() => canWrite(permissions.value.includes('force_unlock'), frozen.value))
const canRenew = computed(() => canWrite(permissions.value.includes('lock'), frozen.value))
const view = computed(() => VIEWS.find((v) => v === route.query.view) ?? 'all')
const list = useRepoLocks(target, view)
const locks = list.items
const loading = computed(() => !list.loaded.value && !list.error.value)
const hrefs = computed(() => {
  const base = repoPath(target.value, 'locks')
  return Object.fromEntries(VIEWS.map((v) => [v, v === 'all' ? base : `${base}?view=${v}`]))
})

const reread = () => Promise.all([list.refresh(), reloadLocks?.(), refreshLockCount()])

const release = (lock: LockInfo) =>
  attempt(async () => {
    failures.value = {}
    await releaseLock(target.value, lock.path)
    await reread()
  })

// The lock may be gone when a renewal is refused, so the list is read again either way.
const renew = (lock: LockInfo) =>
  attempt(async () => {
    const t = target.value
    try {
      const note = await renewOne(lock.path, () => renewLocks(t, [lock.path]))
      if (t !== target.value) return
      const others = Object.entries(failures.value).filter(([p]) => p !== lock.path)
      failures.value = Object.fromEntries(note ? [...others, [lock.path, note]] : others)
    } finally {
      if (t === target.value) await reread()
    }
  })

watch(target, () => (failures.value = {}))

const releaseMany = (picked: LockListItem[]) =>
  attempt(async () => {
    const failed = await releaseEach(picked, (l) => releaseLock(target.value, l.path))
    failures.value = Object.fromEntries(failed.map((f) => [f.lock.path, f.message]))
    await reread()
  })

const rows = computed<LockListItem[]>(() =>
  locks.value.map((l) => (failures.value[l.path] ? { ...l, error: failures.value[l.path] } : l)),
)

const forceRelease = (f: { lock: LockInfo; reason: string }) =>
  attempt(async () => {
    await forceUnlock(target.value, f.lock.path, f.reason)
    await reread()
  })

// Exact only once the viewer's whole list is loaded.
const heldCount = computed(() =>
  (view.value === 'all' || view.value === 'mine') && !list.next.value
    ? locks.value.filter((l) => l.owner === me.value).length
    : undefined,
)
</script>

<template>
  <PynLocksPage
    v-model:query="query"
    :locks="rows"
    bulk
    :me="me || undefined"
    :view="view"
    :hrefs="hrefs"
    :can-force="canForce"
    :renewable="canRenew"
    :lock-limit="repo?.max_locks_per_user"
    :held-count="heldCount"
    :loading="loading"
    :error="error || list.error.value || undefined"
    :has-more="!!list.next.value"
    :busy="busy || list.busy.value"
    @more="list.more"
    @release="release"
    @release-many="releaseMany"
    @renew="renew"
    @force-release="forceRelease"
  />
</template>
