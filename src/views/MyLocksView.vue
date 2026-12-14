<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynEmptyState,
  PynLocksPage,
  PynViewNotice,
  lockRowFromMine,
} from '@avalon-initiative/pyn-common-ui'
import type { LockListItem, MyLock } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref } from 'vue'
import { releaseLock, renewLocks, takeOver } from '../api/repos'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { LOCKS_HINT } from '../state/empty.state'
import { useMyLocks } from '../state/lock-list.state'
import { releaseEach, sameLock, tryRenew } from '../state/my-locks.state'
import { refreshLockCount, refreshTopBar } from '../state/top-bar.state'
import type { ReleaseFailure } from '@avalon-initiative/pyn-common-ui'

const me = inject(sessionKey)!.user
const list = useMyLocks()
const locks = list.items
const failures = ref<ReleaseFailure[]>([])
const notice = ref('')
let noticeId = 0
const query = ref('')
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
    const message = await tryRenew(lock.path, () => renewLocks(lock, [lock.path]))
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
    failures.value = await releaseEach(chosen, (l) => releaseLock(l, l.path))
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
    title="You hold no locks"
    :description="LOCKS_HINT"
    primary-label="Browse repositories"
    primary-href="/"
  />
  <PynLocksPage
    v-else
    v-model:query="query"
    title="Your locks"
    :locks="rows"
    :me="me"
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
