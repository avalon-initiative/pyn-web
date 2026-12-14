<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  type AccessAdd,
  type AccessRow,
  type AccessTab,
  type InviteInfo,
  type Member,
  type NewUser,
  type RepoTeam,
  type RoleGrant,
  type TeamInfo,
  PynConfirmDialog,
  PynLoading,
  PynRepoCollaborators,
  PynViewError,
  orgPath,
  personGrantees,
  repoPath,
  teamGrantees,
  ungrantedTeams,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  addUser,
  createInvite,
  getBaseRole,
  listInvites,
  allMembers,
  listRoles,
  revokeInvite,
  setBaseRole,
  setMember,
} from '../api/repos'
import { ApiError } from '../api/client'
import { fetchRegistration } from '../api/auth'
import { accessWarning, type AccessChange, type AccessWarning } from '../state/access-change.state'
import { canonicalName } from '../state/name.state'
import { listTeams, listRepoTeams, removeRepoTeam, setRepoTeam } from '../api/teams'
import { useAction } from '../state/action.state'
import { repoKey, sessionKey } from '../state/context.state'
import { isRepoOwner } from '../state/repo-access.state'

const PAGE_SIZE = 30
const { target, repo, permissions, org, frozen, reload } = inject(repoKey)!
const { user, admin } = inject(sessionKey)!
const router = useRouter()
const members = ref<Member[]>([])
const grants = ref<RoleGrant[]>([])
const roles = computed(() => grants.value.map((g) => g.role))
// A change shows in its select at once; one that needs a confirmation waits in the dialog.
const pending = ref<AccessChange>()
const warning = ref<AccessWarning | null>(null)
let afterChange: (() => void) | undefined
const unknownPerson = ref('')
const canCreateAccount = ref(false)
const baseRole = ref<string | null>()
const granted = ref<RepoTeam[]>([])
const orgTeams = ref<TeamInfo[]>([])
const invites = ref<InviteInfo[]>([])
const inviteCode = ref('')
const loaded = ref(false)
const tab = ref<AccessTab>('direct')
const query = ref('')
const adding = ref<AccessAdd>()
const inviteOpen = ref(false)
const type = ref('all')
const role = ref('all')
const page = ref(1)
const loading = useAction()
const people = useAction()
const teams = useAction()
const granting = useAction()
const inviting = useAction()
const basing = useAction()

const manage = computed(() => permissions.value.includes('manage_users'))
const showTeams = computed(() => org.value !== null && manage.value)
const isOwner = computed(() => isRepoOwner(target.value.owner, user.value, org.value))

async function load() {
  members.value = await allMembers(target.value)
  grants.value = await listRoles(target.value)
  invites.value = await listInvites(target.value)
  if (!showTeams.value) return
  baseRole.value = await getBaseRole(target.value)
  granted.value = await listRepoTeams(target.value)
  orgTeams.value = await listTeams(target.value.owner)
}

const direct = (m: Member) => m.source === 'direct'
const allRows = computed<Record<AccessTab, AccessRow[]>>(() => {
  const person = (list: Member[]): AccessRow[] =>
    personGrantees(list).map((g) => ({
      ...g,
      kind: 'person',
      owner: !org.value && g.name === target.value.owner,
    }))
  const team: AccessRow[] = teamGrantees(target.value.owner, granted.value).map((g) => ({
    ...g,
    kind: 'team',
  }))
  return {
    direct: [...person(members.value.filter(direct)), ...team],
    organization: person(members.value.filter((m) => !direct(m))),
  }
})
const matching = computed(() => {
  const q = query.value.trim().toLowerCase()
  return allRows.value[tab.value].filter(
    (r) =>
      (type.value === 'all' || r.kind === type.value) &&
      (role.value === 'all' || r.role === role.value) &&
      r.name.toLowerCase().includes(q),
  )
})
const rows = computed(() =>
  matching.value
    .slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE)
    .map((r) =>
      pending.value?.kind === r.kind && pending.value.name === r.name && pending.value.role
        ? { ...r, role: pending.value.role }
        : r,
    ),
)
const shownBaseRole = computed(() =>
  pending.value?.kind === 'base' ? pending.value.role : baseRole.value,
)
const countOf = (rs: AccessRow[], kind: AccessRow['kind']) =>
  rs.filter((r) => r.kind === kind).length

const filter = (id: string, value: string) => {
  if (id === 'type') type.value = value
  else if (id === 'role') role.value = value
}
watch([tab, query, type, role], () => (page.value = 1))

// After a change to the viewer's own role the repository is read again, and a lost right leaves the page.
const run = (
  state: ReturnType<typeof useAction>,
  action: () => Promise<void>,
  own = false,
): Promise<unknown> =>
  state.attempt(async () => {
    await action()
    if (own) {
      await reload()
      if (!manage.value) return void (await router.push(repoPath(target.value)))
    }
    await load()
  })

const currentRole = (c: AccessChange) => {
  if (c.kind === 'base') return baseRole.value ?? null
  if (c.kind === 'team') return granted.value.find((t) => t.slug === c.name)?.role ?? null
  return members.value.find((m) => m.user === c.name)?.role ?? null
}

const send = async (c: AccessChange) => {
  if (c.kind === 'base') baseRole.value = await setBaseRole(target.value, c.role)
  else if (c.kind === 'person') await setMember(target.value, c.name, c.role!)
  else if (c.role) await setRepoTeam(target.value, c.name, c.role)
  else await removeRepoTeam(target.value, c.name)
}

const stateFor = { person: people, team: teams, base: basing }

async function apply() {
  const c = pending.value!
  const own = !!warning.value?.own
  warning.value = null
  await run(stateFor[c.kind], () => send(c), own)
  if (!stateFor[c.kind].error.value) afterChange?.()
  pending.value = undefined
}

function change(c: AccessChange, then?: () => void) {
  if (pending.value) return
  pending.value = c
  afterChange = then
  warning.value = accessWarning(c, {
    viewer: user.value,
    members: members.value,
    teams: orgTeams.value,
    grants: grants.value,
    current: currentRole(c),
  })
  if (!warning.value) void apply()
}

const cancelChange = () => {
  warning.value = null
  pending.value = undefined
}

const setRole = (c: { name: string; role: string }) => {
  const team = tab.value === 'direct' && granted.value.some((t) => t.slug === c.name)
  change({ kind: team ? 'team' : 'person', ...c })
}

watch(adding, () => (unknownPerson.value = ''))

const mayCreateAccount = async () => {
  if (admin.value) return true
  const reg = await fetchRegistration().catch(() => null)
  return reg?.registration === 'open' && !reg.approval && !reg.email_verification
}

// Without a password the name is an existing account's; the server says when there is none.
const add = (u: NewUser) => {
  const name = canonicalName(u.username)
  const done = () => (adding.value = undefined)
  if (!u.password && members.value.some((m) => m.user === name))
    return change({ kind: 'person', name, role: u.role }, done)
  return run(people, async () => {
    if (u.password) await addUser(target.value, { ...u, username: name })
    else {
      try {
        await setMember(target.value, name, u.role)
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'user_not_found')) throw e
        canCreateAccount.value = await mayCreateAccount()
        unknownPerson.value = u.username
        return
      }
    }
    done()
  })
}
const grant = (c: { name: string; role: string }) =>
  run(granting, async () => {
    await setRepoTeam(target.value, c.name, c.role)
    adding.value = undefined
  })
const revoke = (name: string) => change({ kind: 'team', name, role: null })
const invite = (f: { role: string; hours: number }) =>
  run(inviting, async () => {
    inviteCode.value = (await createInvite(target.value, f.role, f.hours)).code
    inviteOpen.value = false
  })
const changeBaseRole = (role: string | null) => change({ kind: 'base', name: '', role })
const dropInvite = (id: string) => run(inviting, () => revokeInvite(target.value, id))

const busy = computed(() => people.busy.value || teams.busy.value || basing.busy.value)
const error = computed(
  () => loading.error.value || people.error.value || teams.error.value || basing.error.value,
)

onMounted(async () => {
  await loading.attempt(load)
  loaded.value = true
})
</script>

<template>
  <PynRepoCollaborators
    v-if="loaded"
    v-model:tab="tab"
    v-model:query="query"
    v-model:adding="adding"
    v-model:inviting="inviteOpen"
    :rows="rows"
    :count="matching.length"
    :roles="roles"
    :base-role="shownBaseRole"
    :can-set-base-role="showTeams && !frozen"
    :visibility="repo?.visibility"
    :can-manage-visibility="isOwner && !frozen"
    :direct-people="countOf(allRows.direct, 'person')"
    :direct-teams="countOf(allRows.direct, 'team')"
    :org-people="countOf(allRows.organization, 'person')"
    :org-teams="0"
    :organization="org?.name"
    :organization-href="org ? orgPath(org.name) : undefined"
    :type="type"
    :role="role"
    :page="page"
    :page-size="PAGE_SIZE"
    :can-manage="manage && !frozen"
    :busy="busy"
    :error="error"
    :teams="ungrantedTeams(orgTeams, granted)"
    :invites="invites"
    :invite-code="inviteCode"
    :add-person-error="people.error.value"
    :add-person-unknown="unknownPerson"
    :add-person-can-create="canCreateAccount"
    :grant-error="granting.error.value"
    :invite-error="inviting.error.value"
    @manage-visibility="router.push(repoPath(target, 'settings'))"
    @create-team="org && router.push(orgPath(org.name, 'teams'))"
    @filter="filter"
    @update:page="page = $event"
    @set-role="setRole"
    @revoke="revoke"
    @set-base-role="changeBaseRole"
    @add-user="add"
    @grant="grant"
    @create-invite="invite"
    @revoke-invite="dropInvite"
  />
  <PynViewError v-else-if="loading.error.value">{{ loading.error.value }}</PynViewError>
  <PynLoading v-else />
  <PynConfirmDialog
    :open="!!warning"
    title="Change access?"
    confirm-label="Change access"
    danger
    @close="cancelChange"
    @confirm="apply"
  >
    <p>{{ warning?.text }}</p>
  </PynConfirmDialog>
</template>
