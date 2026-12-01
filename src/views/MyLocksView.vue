<script setup lang="ts">
import { PynEmptyState, PynLocksPage, lockRowFromMine } from '@avalon-initiative/pyn-common-ui'
import type { LockListItem, MyLock } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref } from 'vue'
import { listMyLocks, releaseLock, renewLocks } from '../api/repos'
import { everyPage } from '../api/paging'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { LOCKS_HINT } from '../state/empty.state'
import { releaseEach, renewOne } from '../state/my-locks.state'
import { refreshTopBar } from '../state/top-bar.state'
import type { ReleaseFailure } from '@avalon-initiative/pyn-common-ui'

const me = inject(sessionKey)!.user
const locks = ref<MyLock[]>([])
const failures = ref<ReleaseFailure[]>([])
const query = ref('')
const loaded = ref(false)
const { busy, error, attempt } = useAction()

const same = (a: MyLock, b: MyLock) => a.owner === b.owner && a.name === b.name && a.path === b.path

const rows = computed<LockListItem[]>(() =>
  locks.value.map((l) => {
    const failed = failures.value.find((f) => same(f.lock, l))
    return { ...lockRowFromMine(l, me.value), ...(failed ? { error: failed.message } : {}) }
  }),
)

const refresh = async () => {
  locks.value = await everyPage(
    (after) => listMyLocks({ after }),
    (p) => p.locks,
  )
}

const held = (row: LockListItem) =>
  locks.value.filter((l) => `${l.owner}/${l.name}` === row.repo && l.path === row.path)

const renew = (row: LockListItem) =>
  attempt(async () => {
    const [lock] = held(row)
    if (!lock) return
    const note = await renewOne(lock.path, () => renewLocks(lock, [lock.path]))
    const others = failures.value.filter((f) => !same(f.lock, lock))
    failures.value = note ? [...others, { lock, message: note }] : others
    await refresh()
  })

const releaseMany = (picked: LockListItem[]) =>
  attempt(async () => {
    const chosen = picked.flatMap(held)
    if (!chosen.length) return
    failures.value = await releaseEach(chosen, (l) => releaseLock(l, l.path))
    await refresh()
    void refreshTopBar()
  })

onMounted(async () => {
  await attempt(refresh)
  loaded.value = true
})
</script>

<template>
  <PynEmptyState
    v-if="loaded && !locks.length && !error"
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
    :busy="busy"
    bulk
    renewable
    :loading="!loaded"
    :error="error || undefined"
    @release="releaseMany([$event])"
    @release-many="releaseMany"
    @renew="renew"
  />
</template>
