<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynButton,
  PynEmptyState,
  PynOrgHome,
  PynProfileHeader,
  PynProfileLayout,
  PynReadme,
  PynRepoList,
  PynSignInPrompt,
  PynViewAction,
  PynViewError,
  PynLoading,
  orgPath,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isActing } from '../state/acting.state'
import { listOrgMembers } from '../api/orgs'
import { getProfile } from '../api/profile'
import type { PublicProfile } from '../api/profile'
import { fetchContent, fetchTree, getRepo } from '../api/repos'
import { useAction } from '../state/action.state'
import { orgKey, sessionKey } from '../state/context.state'
import { loadProfileReadme, peopleOf } from '../state/profile-readme.state'
import { refusedSignedOut } from '../state/public.state'
import { signInHref } from '../state/sign-in.state'
import { repoRows, sortRepos } from '../state/repo.state'
import { useRepoList, useStarred } from '../state/repo-list.state'
import { topLanguages, topTopics } from '../state/repo-about.state'
import NotFoundView from './NotFoundView.vue'
import OwnerUsagePanel from './OwnerUsagePanel.vue'
import { ApiError } from '../api/client'
import type { PersonEntry, ReadmeDoc } from '@avalon-initiative/pyn-common-ui'
import type { RepoDetails } from '../types/repo.types'

const { name, org } = inject(orgKey)!
const self = inject(sessionKey)!.user
const router = useRouter()
const route = useRoute()
const PEOPLE_SHOWN = 12
const NO_ROLE = 'Read (public)'
const orgRepos = useRepoList(name, undefined, true)
const starredList = useStarred(name)
const ownRepos = ref<RepoDetails[]>([])
const repos = computed(() => (org.value ? orgRepos.items.value : ownRepos.value))
const hasMore = computed(() =>
  current.value === 'stars' ? !!starredList.next.value : !!orgRepos.next.value,
)
const moreBusy = computed(() =>
  current.value === 'stars' ? starredList.busy.value : orgRepos.busy.value,
)
const starred = computed(() => (starredList.loaded.value ? starredList.items.value : undefined))
// A failed first page; a failed later page leaves the loaded ones showing.
const starredError = computed(() => (starredList.loaded.value ? '' : starredList.error.value))
// A signed-in viewer without a role sees a public repository as read-only.
const rows = computed(() => repoRows(repos.value, self.value ? NO_ROLE : undefined))
const starredRows = computed(() => starred.value && repoRows(starred.value))
const languages = computed(() => topLanguages(repos.value))
const topics = computed(() => topTopics(repos.value))
const people = ref<PersonEntry[]>([])
const readme = ref<ReadmeDoc | null>(null)
const profile = ref<PublicProfile | null>(null)
const loaded = ref(false)
// A signed-out miss reads the same for a private, an organization and a missing name.
const gated = ref(false)
const missing = ref(false)
const { error, attempt } = useAction()
// Acting as an account, its pages are shown as anyone else's: nothing to create or edit.
const own = computed(() => !isActing() && name.value === self.value)
const mine = computed(() => (org.value ? org.value.role === 'owner' && !isActing() : own.value))
const current = computed(() => {
  const view = String(route.name ?? '').replace(/^owner-?/, '')
  return view === 'repositories' || view === 'stars' || view === 'usage' ? view : ''
})
const newRepo = computed(() => `/_/new?owner=${encodeURIComponent(name.value)}`)
const noRepos = computed(() => ({
  title: mine.value
    ? 'This organization has no repositories yet'
    : `${name.value} has no repositories you can see`,
  primaryLabel: mine.value ? 'Create a repository' : undefined,
  primaryHref: mine.value ? newRepo.value : undefined,
}))
const readers = { tree: fetchTree, content: fetchContent }

// An organization's page is its home; a user's is the profile.
watch(
  name,
  async () => {
    loaded.value = false
    gated.value = false
    missing.value = false
    profile.value = null
    orgRepos.reset()
    starredList.reset()
    ownRepos.value = []
    people.value = []
    readme.value = null
    await attempt(async () => {
      try {
        let profileRepo: RepoDetails[] = repos.value
        if (org.value) {
          await orgRepos.load()
          if (orgRepos.failure.value) throw orgRepos.failure.value
          profileRepo = orgRepos.items.value
          // The profile repository is named like the owner, which may lie past the first page.
          if (orgRepos.next.value && !profileRepo.some((r) => r.name === name.value))
            profileRepo = await getRepo({ owner: name.value, name: name.value }).then(
              (r) => [r],
              () => [],
            )
          if (org.value.role)
            people.value = peopleOf(
              (
                await listOrgMembers(name.value, { limit: PEOPLE_SHOWN }).catch(() => ({
                  members: [],
                }))
              ).members,
            )
        } else {
          profile.value = await getProfile(name.value)
          ownRepos.value = sortRepos(profile.value.repositories)
          profileRepo = ownRepos.value
          await starredList.load()
        }
        readme.value = await loadProfileReadme(name.value, profileRepo, readers)
      } catch (e) {
        if (!self.value && refusedSignedOut(e)) gated.value = true
        else if (e instanceof ApiError && e.status === 404) missing.value = true
        else throw e
      }
    })
    loaded.value = true
  },
  { immediate: true },
)
</script>

<template>
  <NotFoundView v-if="missing" />
  <PynViewError v-else-if="error">{{ error }}</PynViewError>
  <PynSignInPrompt
    v-else-if="gated"
    message="Sign in to see this page, or check the address."
    :sign-in-href="signInHref(route.fullPath)"
  />
  <PynLoading v-else-if="!loaded" />
  <template v-else>
    <PynProfileLayout
      v-if="profile"
      :username="profile.user"
      :current="current"
      :self="own"
      :stars="starredError ? null : (profile.starred_count ?? starred?.length)"
      :starred-repos="starredRows"
      :repos="rows"
      :repository-count="profile.repository_count"
      :has-more="hasMore"
      :busy="moreBusy"
      :orgs="profile.organizations"
      @more="(l) => l === 'starred' && starredList.more()"
    >
      <template #profile>
        <PynProfileHeader
          column
          :username="profile.user"
          :display-name="profile.profile.display_name"
          :avatar-url="profile.profile.avatar_url"
          :bio="profile.profile.bio"
          :location="profile.profile.location"
          :company="profile.profile.company"
          :links="profile.profile.links"
          :created-at="profile.created_at"
        >
          <template v-if="own" #actions>
            <PynButton
              label="Edit profile"
              variant="secondary"
              @click="router.push('/_/settings/profile')"
            />
          </template>
        </PynProfileHeader>
      </template>
      <template v-if="starredError" #starred>
        <PynViewError>{{ starredError }}</PynViewError>
      </template>
      <template v-if="readme" #readme>
        <PynReadme :readme="readme" :owner="name" :name="name" />
      </template>
      <template v-if="current === 'usage'" #default>
        <OwnerUsagePanel />
      </template>
      <template v-if="!repos.length" #repositories>
        <PynEmptyState
          compact
          :heading-level="3"
          :title="mine ? 'You have no repositories yet' : `${name} has no repositories you can see`"
          :primary-label="mine ? 'Create a repository' : undefined"
          :primary-href="mine ? '/_/new' : undefined"
        />
      </template>
    </PynProfileLayout>
    <PynOrgHome
      v-else-if="!current"
      :repos="rows"
      :has-more="hasMore"
      :busy="moreBusy"
      :people="people"
      :people-href="org?.role ? orgPath(name, 'members') : undefined"
      :languages="languages.length ? languages : undefined"
      :topics="topics.length ? topics : undefined"
      @more="orgRepos.more"
    >
      <template v-if="readme" #readme>
        <PynReadme :readme="readme" :owner="name" :name="name" />
      </template>
      <template v-if="mine && repos.length" #repositoryActions>
        <PynViewAction :href="newRepo" primary>New repository</PynViewAction>
      </template>
      <template v-if="!repos.length" #repositories>
        <PynEmptyState compact :heading-level="3" v-bind="noRepos" />
      </template>
    </PynOrgHome>
    <PynRepoList
      v-else-if="repos.length"
      boxed
      hide-owner
      :repos="rows"
      :has-more="hasMore"
      :busy="moreBusy"
      @more="orgRepos.more"
    >
      <template v-if="mine" #actions>
        <PynViewAction :href="newRepo" primary>New repository</PynViewAction>
      </template>
    </PynRepoList>
    <PynEmptyState v-else v-bind="noRepos" />
  </template>
</template>
