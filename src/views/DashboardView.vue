<script setup lang="ts">
import {
  PynDashboard,
  PynDashboardActivity,
  PynDashboardFirstRun,
  PynDashboardLocks,
  PynDashboardNotices,
  PynOrgInvitations,
  sortOrgs,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { isActing } from '../state/acting.state'
import { listMyActivity } from '../api/activity'
import { listAnnouncements } from '../api/announcements'
import { listMyOrgs } from '../api/orgs'
import { allRepos, listMyLocks } from '../api/repos'
import { everyPage } from '../api/paging'
import { announcementPath } from '../state/announcements.state'
import { sessionKey } from '../state/context.state'
import { ACTIVITY_PAGE, NOTICES_SHOWN, useCard, usePagedCard } from '../state/dashboard.state'
import { useInvitationAnswers } from '../state/invitation-answers.state'
import { myInvitations } from '../state/invitations.state'
import { followClick } from '../state/links.state'
import { sortRepos } from '../state/repo.state'
import { refreshInvitations } from '../state/session-data.state'
import type {
  Announcement,
  MyLock,
  OrgInfo,
  RecentActivity,
  RepoInfo,
} from '@avalon-initiative/pyn-common-ui'

const session = inject(sessionKey)
const router = useRouter()
const expired = () => session?.expire()

const repos = useCard<RepoInfo[]>(async () => sortRepos(await allRepos()), [], expired)
const orgs = useCard<OrgInfo[]>(
  async () => (isActing() ? [] : sortOrgs(await listMyOrgs())),
  [],
  expired,
)
const locks = useCard<MyLock[]>(
  () =>
    everyPage(
      (after) => listMyLocks({ after }),
      (p) => p.locks,
    ),
  [],
  expired,
)
const announcements = useCard<Announcement[]>(
  async () => (await listAnnouncements(NOTICES_SHOWN)).announcements,
  [],
  expired,
)
const activity = usePagedCard<RecentActivity>(async (before) => {
  const page = await listMyActivity(ACTIVITY_PAGE, before)
  return { items: page.entries, next: page.next_before }
}, expired)
const invitations = computed(() => (isActing() ? [] : myInvitations.value))
const {
  busyOrg,
  error: inviteError,
  accept,
  decline,
} = useInvitationAnswers(refreshInvitations, (path) => router.push(path))
const now = new Date()
const openAnnouncement = (a: Announcement, e: MouseEvent) =>
  followClick(router, e, announcementPath(a))
const loaded = computed(() => !repos.loading.value && !orgs.loading.value)
const firstRun = computed(
  () =>
    !isActing() &&
    loaded.value &&
    !repos.error.value &&
    !orgs.error.value &&
    !repos.data.value.length &&
    !orgs.data.value.length,
)

onMounted(
  () =>
    void Promise.all([
      repos.load(),
      orgs.load(),
      locks.load(),
      announcements.load(),
      activity.load(),
      refreshInvitations(),
    ]),
)
</script>

<template>
  <PynDashboard>
    <template v-if="invitations.length || inviteError" #header>
      <PynOrgInvitations
        :invitations="invitations"
        :busy-org="busyOrg"
        :error="inviteError"
        empty=""
        @accept="accept"
        @decline="decline"
      />
    </template>
    <template #main>
      <PynDashboardFirstRun v-if="firstRun" />
      <template v-else>
        <PynDashboardLocks
          :locks="locks.data.value"
          :now="now"
          :loading="locks.loading.value"
          :error="locks.error.value"
          view-all-href="/_/locks"
          @retry="locks.load"
        />
        <PynDashboardLocks
          kind="expiring"
          :locks="locks.data.value"
          :now="now"
          :loading="locks.loading.value"
          :error="locks.error.value"
          view-all-href="/_/locks"
          @retry="locks.load"
        />
        <PynDashboardActivity
          :entries="activity.data.value"
          :now="now"
          :loading="activity.loading.value"
          :error="activity.error.value"
          :has-more="activity.hasMore.value"
          :busy="activity.busy.value"
          @retry="activity.load"
          @more="activity.more"
        />
      </template>
    </template>
    <template #side>
      <PynDashboardNotices
        :announcements="announcements.data.value"
        :now="now"
        :loading="announcements.loading.value"
        :error="announcements.error.value"
        :announcement-href="announcementPath"
        @retry="announcements.load"
        @open="openAnnouncement"
      />
    </template>
  </PynDashboard>
</template>
