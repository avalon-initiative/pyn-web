<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynButton,
  PynDashboard,
  PynDashboardActivity,
  PynDashboardAssigned,
  PynDashboardFirstRun,
  PynDashboardLocks,
  PynDashboardNotices,
  PynOrgInvitations,
  PynViewNotice,
  orgPath,
  repoPath,
  repoSlug,
  sortOrgs,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onBeforeUnmount, onMounted } from 'vue'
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
import { useT } from '../state/i18n.state'
import { useInvitationAnswers } from '../state/invitation-answers.state'
import { myInvitations } from '../state/invitations.state'
import { followClick } from '../state/links.state'
import {
  myIssuesPage,
  myIssueTotal,
  myPullsPage,
  myPullTotal,
  myWorkSupported,
} from '../state/my-work.state'
import { sortRepos } from '../state/repo.state'
import { refreshInvitations } from '../state/session-data.state'
import { SITE_LINKS } from '../state/site.state'
import { joinedByInvite } from '../state/welcome.state'
import type {
  Announcement,
  MyLock,
  OrgInfo,
  RecentActivity,
  RepoInfo,
} from '@avalon-initiative/pyn-common-ui'

const { t } = useT()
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
// As many rows as the Assigned panel lists per group.
const ASSIGNED = 5
const issues = useCard(async () => (await myIssuesPage({ limit: ASSIGNED })).items, [], expired)
const pulls = useCard(async () => (await myPullsPage({ limit: ASSIGNED })).items, [], expired)
const assigned = [issues, pulls, locks]
const assignedLoading = computed(() => assigned.some((c) => c.loading.value))
// The panel takes one error for all of it, so it gets one only when nothing could be read.
const assignedError = computed(() =>
  assigned.every((c) => c.error.value) ? issues.error.value : '',
)
const assignedFailed = computed(() =>
  assignedError.value
    ? []
    : [
        { card: issues, name: t('dashboardView.issues') },
        { card: pulls, name: t('dashboardView.pulls') },
        { card: locks, name: t('dashboardView.locks') },
      ].filter((g) => g.card.error.value),
)
const loadAssigned = () => Promise.all(assigned.map((c) => c.load()))
const announcements = useCard<Announcement[]>(
  async () => (await listAnnouncements(NOTICES_SHOWN)).announcements,
  [],
  expired,
)
const activity = usePagedCard<RecentActivity>(async (before) => {
  const page = await listMyActivity(ACTIVITY_PAGE, before)
  return { items: page.entries, next: page.next_before }
}, expired)
/** What the new account was given: its organizations, or else the repositories shared with it. */
const joined = computed(() => {
  if (!joinedByInvite.value) return []
  return orgs.data.value.length
    ? orgs.data.value.map((o) => ({ name: o.name, href: orgPath(o.name) }))
    : repos.data.value.map((r) => ({ name: repoSlug(r), href: repoPath(r) }))
})
onBeforeUnmount(() => (joinedByInvite.value = false))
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
      loadAssigned(),
      announcements.load(),
      activity.load(),
      refreshInvitations(),
    ]),
)
</script>

<template>
  <PynDashboard>
    <template v-if="joined.length || invitations.length || inviteError" #header>
      <PynViewNotice
        v-if="joined.length"
        tone="success"
        :title="`You joined ${joined.map((j) => j.name).join(', ')}`"
        dismissible
        persistent
        @dismiss="joinedByInvite = false"
      >
        <template v-for="j in joined" :key="j.name">
          <a :href="j.href">{{ j.name }} repositories</a> ·
        </template>
        <a :href="SITE_LINKS.gettingStarted">Getting started guide</a>
      </PynViewNotice>
      <PynOrgInvitations
        v-if="invitations.length || inviteError"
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
        <!-- A server without the issue and pull request lists keeps the panel of held locks. -->
        <PynDashboardLocks
          v-if="myWorkSupported === false"
          :locks="locks.data.value"
          :now="now"
          :loading="locks.loading.value"
          :error="locks.error.value"
          view-all-href="/_/locks"
          @retry="locks.load"
        />
        <PynViewNotice v-if="myWorkSupported !== false && assignedFailed.length" tone="warning">
          {{
            t('dashboardView.assignedPartial', {
              failed: assignedFailed.map((g) => g.name).join(', '),
            })
          }}
          <PynButton
            :label="t('dashboardView.retry')"
            @click="assignedFailed.forEach((g) => g.card.load())"
          />
        </PynViewNotice>
        <PynDashboardAssigned
          v-if="myWorkSupported !== false"
          :issues="issues.data.value"
          :pulls="pulls.data.value"
          :locks="locks.data.value"
          :issue-total="myIssueTotal"
          :pull-total="myPullTotal"
          :now="now"
          :loading="assignedLoading"
          :error="assignedError"
          @retry="loadAssigned"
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
