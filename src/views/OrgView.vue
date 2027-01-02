<script setup lang="ts">
import {
  PynOrgHeader,
  PynOwnerFrozenNotice,
  PynViewError,
  PynLoading,
} from '@avalon-initiative/pyn-common-ui'
import NotFoundView from './NotFoundView.vue'
import { computed, inject, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { listBoards } from '../api/boards'
import { listDirectoryTeams } from '../api/directory'
import { listOrgMilestones } from '../api/milestones'
import { findOrg, getOrgProfile, getOwnerFreeze } from '../api/orgs'
import { isActing } from '../state/acting.state'
import { useAction } from '../state/action.state'
import { orgKey, sessionKey } from '../state/context.state'
import { orgNav, publishNav } from '../state/nav-context.state'
import { mayReadFreeze, useOwnerFreeze } from '../state/freeze.state'
import type { OrgInfo } from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'

const route = useRoute()
const name = computed(() => String(route.params.owner))
const { user, admin } = inject(sessionKey)!
const section = computed(() => String(route.path.split('/')[3] ?? ''))
const org = ref<OrgInfo | null>(null)
const loaded = ref(false)
// The freeze route is for the owner, an organization's members and administrators: others are not asked.
const canReadFreeze = computed(
  () =>
    loaded.value &&
    !isActing() &&
    mayReadFreeze({
      owner: name.value,
      self: user.value,
      member: !!org.value?.role,
      admin: admin.value,
    }),
)
const { freeze, frozen } = useOwnerFreeze(name, getOwnerFreeze, canReadFreeze)
const profile = ref<Schemas['OrgProfile'] | null>(null)
const milestones = ref(false)
const boards = ref(false)
const directory = ref(false)
const userPage = computed(() =>
  ['owner', 'owner-repositories', 'owner-stars', 'owner-usage'].includes(String(route.name)),
)
const { error, attempt } = useAction()

// A name that is not an organization is a user: only the profile page applies.
async function load() {
  // Organization lookups need an account: signed out, every name is shown as a user's page.
  if (!user.value) return
  // Account names and organization names share one namespace: the viewer's own name is a user.
  if (name.value === user.value) return
  const asked = name.value
  return attempt(async () => {
    try {
      const found = await findOrg(asked)
      // The profile only decorates the header: without it the name stands alone.
      const decor = found ? await getOrgProfile(asked).catch(() => null) : null
      if (asked !== name.value) return
      org.value = found
      profile.value = decor
      if (found) {
        void loadMilestoneSupport(asked)
        void loadBoardSupport(asked)
        if (found.role) void loadDirectorySupport(asked)
      }
    } catch (e) {
      if (asked === name.value) throw e
    }
  })
}

// An older server has no organization milestones and answers 404.
async function loadMilestoneSupport(asked: string) {
  try {
    await listOrgMilestones(asked, 'open', undefined, 1)
    if (asked === name.value) milestones.value = true
  } catch {
    // Without them the sidebar offers none.
  }
}

// Boards answer 404 to non-members and on an older server.
async function loadBoardSupport(asked: string) {
  try {
    await listBoards(asked)
    if (asked === name.value) boards.value = true
  } catch {
    // Without them the sidebar offers none.
  }
}

// The directory is for members; an older server has none.
async function loadDirectorySupport(asked: string) {
  try {
    await listDirectoryTeams(asked, { limit: 1 })
    if (asked === name.value) directory.value = true
  } catch {
    // Without it the sidebar offers none.
  }
}

watch(
  name,
  async () => {
    org.value = null
    profile.value = null
    milestones.value = false
    boards.value = false
    directory.value = false
    error.value = ''
    loaded.value = false
    const asked = name.value
    await load()
    if (asked === name.value) loaded.value = true
  },
  { immediate: true },
)

publishNav(orgNav, () =>
  org.value
    ? {
        name: org.value.name,
        role: org.value.role,
        avatarUrl: profile.value?.avatar_url,
        milestones: milestones.value,
        boards: boards.value,
        directory: directory.value,
      }
    : null,
)
provide(orgKey, { name, org, frozen, reload: async () => void (await load()) })
</script>

<template>
  <PynViewError v-if="error">{{ error }}</PynViewError>
  <PynLoading v-else-if="!loaded" />
  <template v-else>
    <PynOwnerFrozenNotice v-if="freeze && (org || userPage)" :freeze="freeze" />
    <template v-if="org">
      <PynOrgHeader
        :name="org.name"
        :created-at="org.created_at"
        :role="org.role"
        :current="section"
        :description="profile?.description"
        :avatar-url="profile?.avatar_url"
        hide-tabs
      />
      <RouterView />
    </template>
    <template v-else-if="userPage">
      <RouterView />
    </template>
    <NotFoundView v-else />
  </template>
</template>
