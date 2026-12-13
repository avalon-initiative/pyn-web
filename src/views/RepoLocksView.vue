<script setup lang="ts">
import { PynLocksPage, PynViewNotice, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { LockInfo, LockListItem, LockView } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref } from 'vue'
import { useRoute } from 'vue-router'
import { forceUnlock, releaseLock, renewLocks, takeOver } from '../api/repos'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useRepoLocks } from '../state/lock-list.state'
import { countsForViewer, releaseEach, sameLock, tryRenew } from '../state/my-locks.state'
import { refreshLockCount } from '../state/top-bar.state'

const VIEWS: LockView[] = ['all', 'mine', 'expiring', 'stale']

const { target, repo, permissions, frozen, reloadLocks } = inject(repoKey)!
const me = inject(sessionKey)!.user
const route = useRoute()
const query = ref('')
const failures = ref<{ lock: LockInfo; message: string }[]>([])
const notice = ref('')
let noticeId = 0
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
    failures.value = []
    notice.value = ''
    await releaseLock(target.value, lock.path)
    await reread()
  })

// A refused renewal shows on the lock's row, or above the list when the lock is gone.
const renew = (lock: LockInfo) =>
  attempt(async () => {
    failures.value = failures.value.filter((f) => f.lock.path !== lock.path)
    notice.value = ''
    const message = await tryRenew(lock.path, () => renewLocks(target.value, [lock.path]))
    await reread()
    if (!message) return
    if (locks.value.some((l) => sameLock(l, lock))) failures.value.push({ lock, message })
    else {
      notice.value = message
      noticeId++
    }
  })

const take = (lock: LockInfo) =>
  attempt(async () => {
    failures.value = []
    notice.value = ''
    await takeOver(target.value, lock.path)
    await reread()
  })

const releaseMany = (picked: LockListItem[]) =>
  attempt(async () => {
    notice.value = ''
    failures.value = await releaseEach(picked, (l) => releaseLock(target.value, l.path))
    await reread()
  })

const rows = computed<LockListItem[]>(() =>
  locks.value.map((l) => {
    const failed = failures.value.find((f) => sameLock(f.lock, l))
    return failed ? { ...l, error: failed.message } : l
  }),
)

const forceRelease = (f: { lock: LockInfo; reason: string }) =>
  attempt(async () => {
    await forceUnlock(target.value, f.lock.path, f.reason)
    await reread()
  })

// Exact only once the viewer's whole list is loaded.
const heldCount = computed(() =>
  (view.value === 'all' || view.value === 'mine') && !list.next.value
    ? locks.value.filter((l) => countsForViewer(l, me.value)).length
    : undefined,
)
</script>

<template>
  <PynViewNotice
    v-if="notice"
    :key="noticeId"
    tone="warning"
    dismissible
    persistent
    @dismiss="notice = ''"
  >
    {{ notice }}
  </PynViewNotice>
  <PynLocksPage
    v-model:query="query"
    :locks="rows"
    bulk
    :me="me || undefined"
    :view="view"
    :hrefs="hrefs"
    :can-force="canForce"
    :renewable="canRenew"
    :takeable="canRenew"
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
    @take-over="take"
    @force-release="forceRelease"
  />
</template>
