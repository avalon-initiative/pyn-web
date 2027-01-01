<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynRepoShell,
  PynOwnerFrozenNotice,
  PynSignInPrompt,
  orgPath,
  PynViewError,
  PynViewSummary,
  PynViewAction,
  PynViewNotice,
  PynBranchCompare,
  blobPath,
  repoPath,
  FORK_CREATE,
  type ForkLink,
  type SocialKind,
} from '@avalon-initiative/pyn-common-ui'
import { computed, inject, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '../api/client'
import { everyPage } from '../api/paging'
import { findOrg, getOwnerFreeze } from '../api/orgs'
import {
  compareBranch,
  deleteStar,
  deleteWatch,
  getRepo,
  listBranches,
  listCommits,
  listForks,
  listLocks,
  repoLockSummary,
  fetchSummary,
  putStar,
  putWatch,
  repoMe,
} from '../api/repos'
import { listIssues } from '../api/issues'
import { listMilestones } from '../api/milestones'
import { listPulls } from '../api/pulls'
import { listTags } from '../api/tags'
import { useAction } from '../state/action.state'
import { useBranches, useRefName, useViewing } from '../state/branch.state'
import { compareChanges, useBranchCompare } from '../state/compare.state'
import { repoKey, sessionKey } from '../state/context.state'
import { useContributorCommits } from '../state/contributors.state'
import { useT } from '../state/i18n.state'
import { mayReadFreeze, useOwnerFreeze } from '../state/freeze.state'
import { refusedSignedOut } from '../state/public.state'
import { signInHref } from '../state/sign-in.state'
import { summaryCache } from '../state/summary-cache.state'
import { useRepoStar } from '../state/repo-star.state'
import { useRepoWatch } from '../state/repo-watch.state'
import { canFork, forkButton, forkLinks, forkOf } from '../state/repo-fork.state'
import { codeTabs, isCodePage, repoSettingsSections } from '../state/nav.state'
import { publishNav, repoNav } from '../state/nav-context.state'
import { isRepoOwner, readerPermissions, sessionPermissions } from '../state/repo-access.state'
import { isActing } from '../state/acting.state'
import { lockHolders, railBranches } from '../state/repo-rail.state'
import { useTags } from '../state/tags.state'
import type { LockInfo, OrgInfo, RepoFact } from '@avalon-initiative/pyn-common-ui'
import NotFoundView from './NotFoundView.vue'
import type { RepoDetails } from '../types/repo.types'

const STRIP_LOCKS = 50
const MAX_PAGE = 200
const CONTRIBUTOR_COMMITS = 200
const FORK_MENU = 10
const { t } = useT()
const route = useRoute()
const router = useRouter()
const { user, admin, requestSignIn } = inject(sessionKey)!
const owner = computed(() => String(route.params.owner))
const name = computed(() => String(route.params.name))
const section = computed(() => {
  const [first, ...rest] = route.path.split('/').slice(3)
  // Milestones belong to the Issues tab.
  if (first === 'milestones') return 'issues'
  return first === 'tree' || first === 'blob' || first === 'edit' || first === 'commit'
    ? ''
    : [first, ...rest].filter(Boolean).join('/')
})

const landing = computed(() => route.name === 'files' || route.name === 'tree')
const signedOut = computed(() => !user.value)
const org = ref<OrgInfo | null>(null)
// The owner lookup failed for a reason other than not being an organization, so membership is unknown.
const orgUnknown = ref(false)
// The freeze route is for the owner, an organization's members and administrators: others are not asked.
const canReadFreeze = computed(
  () =>
    !isActing() &&
    mayReadFreeze({
      owner: owner.value,
      self: user.value,
      member: orgUnknown.value || (org.value?.name === owner.value && !!org.value.role),
      admin: admin.value,
    }),
)
const { freeze, frozen } = useOwnerFreeze(owner, getOwnerFreeze, canReadFreeze)
const target = computed(() => ({ owner: owner.value, name: name.value }))
const repo = ref<RepoDetails | null>(null)
const permissions = ref<string[]>([])
const locks = ref<LockInfo[] | null>(null)
const lockCount = ref<number | undefined>(undefined)
const openPulls = ref<number | undefined>(undefined)
const forks = ref<ForkLink[] | undefined>(undefined)
const openIssues = ref<number | undefined>(undefined)
const issuesSupported = ref<boolean | undefined>(undefined)
const milestonesSupported = ref(false)
const notFound = ref(false)
const ownerAvatar = computed(() => repo.value?.owner_identity?.avatar_url ?? null)
// A signed-out miss reads the same for a private and a missing repository.
const gated = ref(false)
const { error, attempt } = useAction()
const branch = useRefName()
const summaries = summaryCache((b) => fetchSummary(target.value, undefined, b))
// Another repository or another account starts with nothing kept.
watch([target, user], summaries.clear, { flush: 'sync' })
const picker = useBranches(target, (t) =>
  everyPage(
    (after) => listBranches(t, { after }),
    (p) => p.branches,
  ),
)
const viewing = useViewing(branch)
const tagList = useTags(target, listTags)
const contributors = useContributorCommits(target, (t, since) =>
  listCommits(t, { since, limit: CONTRIBUTOR_COMMITS }),
)
const tagsHref = computed(() => repoPath(target.value, 'tags'))

// The address names a tag the same way as a branch; the server tells them apart.
const selectRef = (name: string) => picker.select(name)
const compareHead = computed(() =>
  branch.value && picker.has(branch.value) && branch.value !== picker.defaultName.value
    ? branch.value
    : undefined,
)
const star = useRepoStar(() => signedOut.value, requestSignIn, {
  put: () => putStar(target.value),
  remove: () => deleteStar(target.value),
})
const watching = useRepoWatch(() => signedOut.value, requestSignIn, {
  put: (level) => putWatch(target.value, level),
  remove: () => deleteWatch(target.value),
})
// Watching, starring and forking are the account's own, closed to an access session.
const social = computed(() => {
  if (isActing()) return undefined
  const s = { watch: watching.button.value, star: star.button.value }
  const r = repo.value
  if (r) return { ...s, fork: forkButton(r), forks: forks.value }
  return s.watch || s.star ? s : undefined
})
const forkPage = computed(() => repoPath(target.value, 'fork'))

function onSocial(kind: SocialKind) {
  if (kind === 'star') return star.toggle()
  if (kind === 'watch') return watching.toggle()
  if (signedOut.value) return requestSignIn?.()
  if (repo.value && canFork(repo.value)) void router.push(forkPage.value)
}

function onSocialMenu(kind: SocialKind, id: string) {
  if (kind === 'watch') return watching.choose(id)
  if (kind === 'fork' && id === FORK_CREATE) void router.push(forkPage.value)
}

const compare = useBranchCompare(target, compareHead, compareBranch)
const showCompare = computed(
  () =>
    !!compareHead.value && !!(compare.result.value || compare.loading.value || compare.error.value),
)
const compareProps = computed(() => ({
  base: compare.result.value?.base ?? picker.defaultName.value,
  head: compare.result.value?.head ?? compareHead.value ?? '',
  status: compare.result.value?.status ?? ('identical' as const),
  ahead: compare.result.value?.ahead ?? 0,
  behind: compare.result.value?.behind ?? 0,
  countsCapped: compare.result.value?.counts_capped,
  maxCommits: compare.result.value?.max_commits,
  changes: compare.result.value ? compareChanges(compare.result.value) : [],
  truncated: compare.result.value?.truncated,
  loading: compare.loading.value,
  error: compare.error.value || undefined,
}))

// A deleted path is not on the branch, so it opens on the default branch.
function openChange(path: string) {
  const change = compare.result.value?.changes.find((c) => c.path === path)
  const on = change?.kind === 'deleted' ? undefined : compareHead.value
  void router.push(blobPath(target.value, path, on))
}

async function load() {
  const t = target.value
  notFound.value = false
  gated.value = false
  orgUnknown.value = false
  return attempt(async () => {
    try {
      const [info, me, owningOrg] = signedOut.value
        ? [await getRepo(t), { permissions: [] }, null]
        : await Promise.all([
            getRepo(t),
            repoMe(t),
            // Account and organization names share one namespace: the viewer's own name is a user.
            t.owner === user.value
              ? null
              : findOrg(t.owner).catch(() => {
                  orgUnknown.value = true
                  return null
                }),
          ])
      repo.value = info
      star.sync(info)
      watching.sync(info)
      permissions.value = sessionPermissions(readerPermissions(me.permissions, info.visibility))
      org.value = owningOrg
    } catch (e) {
      if (signedOut.value && refusedSignedOut(e)) gated.value = true
      else if (e instanceof ApiError && e.status === 404) notFound.value = true
      else throw e
    }
  })
}

// The strip shows a page of holders, plus the viewer's own locks for the usage line.
// A page that already read the locks (the Code page) is not overwritten by the visit's first read.
async function loadLocks(again = false) {
  const t = target.value
  try {
    const [summary, page, mine] = await Promise.all([
      repoLockSummary(t),
      listLocks(t, { limit: STRIP_LOCKS }),
      signedOut.value ? null : listLocks(t, { filter: 'mine', limit: MAX_PAGE }),
    ])
    if (t !== target.value || (!again && lockCount.value !== undefined)) return
    const seen = new Set(page.locks.map((l) => l.path))
    locks.value = [...page.locks, ...(mine?.locks ?? []).filter((l) => !seen.has(l.path))]
    lockCount.value = summary.live
  } catch {
    // The count is a convenience: no strip and no badge without it.
  }
}

async function loadPullCount() {
  const t = target.value
  try {
    const { total } = await listPulls(t, { state: 'open', limit: 1 })
    if (t === target.value) openPulls.value = total
  } catch {
    // The count is a convenience: no badge without it.
  }
}

// An older server has no issues route and answers 404.
async function loadIssueCount() {
  const t = target.value
  try {
    const { total } = await listIssues(t, { state: 'open', limit: 1 })
    if (t !== target.value) return
    openIssues.value = total
    issuesSupported.value = true
    void loadMilestoneSupport()
  } catch (e) {
    if (t === target.value) issuesSupported.value = !(e instanceof ApiError && e.status === 404)
  }
}

// A server may have issues and still no milestones, which answers 404.
let milestonesAsked: typeof target.value | undefined
async function loadMilestoneSupport() {
  const t = target.value
  if (milestonesAsked === t) return
  milestonesAsked = t
  try {
    await listMilestones(t, 'open', undefined, 1)
    if (t === target.value) milestonesSupported.value = true
  } catch {
    // Without an answer the sidebar leaves the page out.
  }
}

// Only a repository with forks asks for them; the first page fills the Fork menu.
async function loadForks() {
  const t = target.value
  forks.value = undefined
  if (!repo.value?.fork_count) return void (forks.value = [])
  try {
    const page = await listForks(t, { limit: FORK_MENU })
    if (t === target.value) forks.value = forkLinks(page.repos)
  } catch {
    // Without the list the menu offers no existing forks.
  }
}

watch(
  target,
  () => {
    repo.value = null
    star.sync(null)
    watching.sync(null)
    locks.value = null
    lockCount.value = undefined
    openPulls.value = undefined
    openIssues.value = undefined
    issuesSupported.value = undefined
    milestonesSupported.value = false
    load().then(() => {
      if (permissions.value.includes('read')) {
        void loadLocks()
        void loadPullCount()
        void loadIssueCount()
      }
      if (repo.value) void loadForks()
    })
  },
  { immediate: true },
)

const branches = computed(() =>
  railBranches(
    picker.options.value,
    compare.result.value && compareHead.value
      ? {
          head: compareHead.value,
          ahead: compare.result.value.ahead,
          behind: compare.result.value.behind,
          countsCapped: compare.result.value.counts_capped,
        }
      : null,
  ),
)

provide(repoKey, {
  summaries,
  target,
  repo,
  permissions,
  org,
  frozen,
  locks,
  lockCount,
  reloadLocks: () => loadLocks(true),
  starCount: star.starCount,
  watcherCount: watching.watcherCount,
  ownerAvatar,
  branches,
  branchesLoading: picker.loading,
  branchesError: picker.error,
  selectBranch: selectRef,
  viewing: {
    kind: viewing.kind,
    onBranch: viewing.onBranch,
    see: viewing.see,
    fail: viewing.fail,
  },
  reloadBranches: picker.reload,
  tags: tagList.options,
  tagsLoading: tagList.loading,
  tagsError: tagList.error,
  tagsHref,
  reloadTags: tagList.reload,
  reloadPulls: loadPullCount,
  issuesSupported,
  reloadIssues: loadIssueCount,
  compare: { props: compareProps, show: showCompare, open: openChange },
  reload: async () => void (await load()),
  contributors,
})

const tabs = computed(() =>
  isCodePage(route.path)
    ? codeTabs(permissions.value, isRepoOwner(owner.value, user.value, org.value))
    : undefined,
)
publishNav(repoNav, () => {
  const r = repo.value
  return r
    ? {
        owner: r.owner,
        name: r.name,
        avatarUrl: r.icon_url ?? ownerAvatar.value,
        read: permissions.value.includes('read'),
        issues: issuesSupported.value,
        openIssues: openIssues.value,
        milestones: milestonesSupported.value,
        settings: repoSettingsSections({
          target: target.value,
          permissions: permissions.value,
          isOwner: isRepoOwner(owner.value, user.value, org.value),
          serverAdmin: admin.value,
          issues: issuesSupported.value,
          labelsText: t('issueViews.labelsTab'),
        }),
      }
    : null
})
const facts = computed<RepoFact[]>(() => {
  const r = repo.value
  if (!r) return []
  return [
    { value: `${r.lease_hours}h leases`, title: 'How long a lock lasts before it expires' },
    ...(r.role ? [{ label: 'your role', value: r.role }] : []),
    ...(org.value ? [{ value: 'organization' }] : []),
  ]
})
const ownerHref = computed(() => (org.value ? orgPath(owner.value) : `/${owner.value}`))
</script>

<template>
  <PynSignInPrompt
    v-if="gated"
    message="Sign in to see this repository, or check the address."
    :sign-in-href="signInHref(route.fullPath)"
  />
  <NotFoundView v-else-if="notFound" />
  <PynViewError v-else-if="error">{{ error }}</PynViewError>
  <template v-else-if="repo">
    <PynOwnerFrozenNotice v-if="freeze" :freeze="freeze" />
    <PynRepoShell
      :owner="repo.owner"
      :name="repo.name"
      :visibility="repo.visibility"
      :tabs="permissions.includes('read') ? tabs : undefined"
      :current="section"
      :branch="branch"
      :owner-href="ownerHref"
      :owner-avatar-url="ownerAvatar"
      :icon-url="repo.icon_url ?? null"
      :locked-count="lockCount ?? 0"
      :pull-count="openPulls"
      :lock-holders="lockHolders(locks ?? [], user)"
      :facts="facts"
      :hide-lock-strip="section === 'locks'"
      :social="social"
      :fork-of="forkOf(repo)"
      @social="onSocial"
      @social-menu="onSocialMenu"
    >
      <PynViewNotice v-if="star.error.value" tone="danger">{{ star.error.value }}</PynViewNotice>
      <PynViewNotice v-if="watching.error.value" tone="danger">{{
        watching.error.value
      }}</PynViewNotice>
      <PynViewSummary v-if="!permissions.includes('read')">
        You have no role in this repository. Ask an admin to add you or send an invitation.
      </PynViewSummary>
      <PynViewSummary v-else-if="viewing.missing.value" data-unknown-branch>
        This repository has no branch, tag or commit named {{ branch }}. It may have been deleted or
        renamed.
        <PynViewAction :href="route.path" primary>Back to the default branch</PynViewAction>
      </PynViewSummary>
      <template v-else>
        <PynBranchCompare
          v-if="showCompare && !landing"
          v-bind="compareProps"
          @select="openChange"
        />
        <RouterView />
      </template>
    </PynRepoShell>
  </template>
</template>
