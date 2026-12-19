<script setup lang="ts">
import {
  PynEmptyState,
  PynLocksPage,
  PynViewNotice,
  lockRowFromMine,
} from '@avalon-initiative/pyn-common-ui'
import type { LockListItem, LockView, MyLock } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { releaseLock, renewLocks, takeOver } from '../api/repos'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { useMyLocks } from '../state/lock-list.state'
import { releaseEach, sameLock, tryRenew } from '../state/my-locks.state'
import { refreshLockCount, refreshTopBar } from '../state/top-bar.state'
import type { ReleaseFailure } from '@avalon-initiative/pyn-common-ui'

const VIEWS: LockView[] = ['all', 'mine', 'expiring', 'stale']
const LOCKS_PATH = '/_/locks'
const EXPLORE_PATH = '/_/explore'

const { t } = useT()
const me = inject(sessionKey)!.user
const list = useMyLocks()
const locks = list.items
const failures = ref<ReleaseFailure[]>([])
const notice = ref('')
let noticeId = 0
const query = ref('')
// As on a repository's Locks tab: the view comes from ?view= and each view has its own address.
const route = useRoute()
const view = computed(() => VIEWS.find((v) => v === route.query.view) ?? 'all')
const hrefs = Object.fromEntries(
  VIEWS.map((v) => [v, v === 'all' ? LOCKS_PATH : `${LOCKS_PATH}?view=${v}`]),
)
const { busy, error, attempt } = useAction()

const same = (a: MyLock, b: MyLock) => a.owner === b.owner && a.name === b.name && sameLock(a, b)

const rows = computed<LockListItem[]>(() =>
  locks.value.map((l) => {
    const failed = failures.value.find((f) => same(f.lock, l))
    return { ...lockRowFromMine(l, me.value), ...(failed ? { error: failed.message } : {}) }
  }),
)

const loaded = list.loaded
const refresh = () => list.refresh()

const held = (row: LockListItem) =>
  locks.value.filter((l) => `${l.owner}/${l.name}` === row.repo && l.path === row.path)

// A refused renewal shows on the lock's row, or above the list when the lock is gone.
const renew = (row: LockListItem) =>
  attempt(async () => {
    const [lock] = held(row)
    if (!lock) return
    failures.value = failures.value.filter((f) => !same(f.lock, lock))
    notice.value = ''
    const message = await tryRenew(lock.path, () => renewLocks(lock, [lock.path]), t)
    await Promise.all([refresh(), refreshLockCount()])
    if (!message) return
    if (locks.value.some((l) => same(l, lock))) failures.value.push({ lock, message })
    else {
      notice.value = message
      noticeId++
    }
  })

const take = (row: LockListItem) =>
  attempt(async () => {
    const [lock] = held(row)
    if (!lock) return
    await takeOver(lock, lock.path)
    await refresh()
    void refreshTopBar()
  })

const releaseMany = (picked: LockListItem[]) =>
  attempt(async () => {
    const chosen = picked.flatMap(held)
    if (!chosen.length) return
    failures.value = await releaseEach(chosen, (l) => releaseLock(l, l.path), t)
    await refresh()
    void refreshTopBar()
  })

onMounted(list.load)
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
  <PynEmptyState
    v-if="loaded && !locks.length && !error && !list.error.value"
    :title="t('myLocksView.empty.title')"
    :description="t('myLocksView.empty.hint')"
    :primary-label="t('myLocksView.empty.browse')"
    :primary-href="EXPLORE_PATH"
  />
  <PynLocksPage
    v-else
    v-model:query="query"
    :title="t('myLocksView.title')"
    :locks="rows"
    :me="me"
    :view="view"
    :hrefs="hrefs"
    bulk
    renewable
    takeable
    :loading="!loaded && !list.error.value"
    :error="error || list.error.value || undefined"
    :has-more="!!list.next.value"
    :busy="busy || list.busy.value"
    @more="list.more"
    @release="releaseMany([$event])"
    @release-many="releaseMany"
    @renew="renew"
    @take-over="take"
  />
</template>
