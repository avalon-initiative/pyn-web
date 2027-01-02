import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { orgPath, repoPath, sectionGroups } from '@avalon-initiative/pyn-common-ui'
import type { NavGroup, SettingsSection } from '@avalon-initiative/pyn-common-ui'
import type { AppNav } from '../types/nav.types'
import { acting, closedPath, closedToSession, isActing } from './acting.state'
import { useAgentTokens } from './capabilities.state'
import { useT } from './i18n.state'
import { orgNav, repoNav } from './nav-context.state'
import {
  accountSections,
  adminSections,
  homeGroups,
  homeRepos,
  orgGroups,
  orgSettingsSections,
  personalItems,
  repoCurrent,
  repoGroups,
  withoutClosed,
} from './nav.state'
import { myIssueTotal, myPullTotal, myWorkSupported } from './my-work.state'
import { canonicalName } from './name.state'
import { ownProfile } from './own-profile.state'
import { recentItems } from './recent.state'
import { sessionRepos } from './session-data.state'
import { useTopBar } from './top-bar.state'

// Pages about the whole server, which have the destinations as their sidebar.
const HOME_PAGES: Record<string, string> = {
  dashboard: 'home',
  repos: 'repos',
  'new-repo': 'repos',
  orgs: 'orgs',
  'new-org': 'orgs',
  invitations: 'orgs',
  explore: 'explore',
  'my-issues': 'you-issues',
  'my-pulls': 'you-pulls',
  'my-locks': 'locks',
  watching: '',
  people: '',
  announcement: '',
}
const OWNER_CURRENT: Record<string, string> = {
  owner: 'overview',
  'owner-repositories': 'repositories',
  'owner-usage': 'usage',
  'org-directory': 'directory',
  'org-directory-team': 'directory',
  'org-boards': 'boards',
  'org-board': 'boards',
  'org-milestones': 'milestones',
  'org-milestone': 'milestones',
  'org-members': 'people',
  'org-teams': 'teams',
  'org-team': 'teams',
  'org-audit': 'audit',
}
const LIST_OF: Record<string, string> = { 'token-new': 'tokens', 'agent-new': 'agents' }
// The address may carry any casing; the server answers in lowercase.
const sameName = (a: string, b: string) => canonicalName(a) === canonicalName(b)

/** The sidebar of the open page; null where a page has none. */
export function useAppNav(opts: {
  route: RouteLocationNormalizedLoaded
  user: Ref<string>
  admin: Ref<boolean>
  hasProvider: () => boolean
}) {
  const { route, user, admin } = opts
  const { t } = useT()
  const { locksHeld } = useTopBar()
  const query = ref('')
  const agents = ref(false)

  const inAccount = computed(() => route.path.startsWith('/_/settings'))
  watch(
    [inAccount, user],
    () => {
      if (inAccount.value && user.value) {
        const { supported, ready } = useAgentTokens()
        void ready.then(() => (agents.value = !!supported.value))
      }
    },
    { immediate: true },
  )

  const personal = () => {
    const items = personalItems(t, {
      locksHeld: locksHeld.value,
      work: myWorkSupported.value,
      issues: myIssueTotal.value,
      pulls: myPullTotal.value,
    })
    return acting.value ? items.filter((i) => !closedPath(i.href)) : items
  }
  const open = (groups: NavGroup[]) => (acting.value ? withoutClosed(groups, closedPath) : groups)
  /** A page of one repository, organization or settings area: your own pages are pinned under it. */
  const scoped = (groups: NavGroup[]) => ({
    groups: open(groups),
    pinned: user.value ? personal() : undefined,
  })

  const person = () => ({
    title: ownProfile.value.display_name || user.value,
    avatarUrl: ownProfile.value.avatar_url,
  })

  function home(current: string): AppNav | null {
    if (!user.value) return null
    const repos = homeRepos(sessionRepos.value, recentItems.value, query.value)
    return {
      ...person(),
      subtitle: t('appNav.personalAccount'),
      groups: open([{ id: 'you', items: personal() }, ...homeGroups(t, repos)]),
      current: current || undefined,
    }
  }

  function repository(): AppNav | null {
    const repo = repoNav.value
    const owner = String(route.params.owner)
    const name = String(route.params.name)
    const here = repo && sameName(repo.owner, owner) && sameName(repo.name, name)
    // Signed out, a repository that cannot be seen looks like any other page.
    if (!repo || !here || !repo.read)
      return user.value ? { title: name, subtitle: owner, ...scoped([]) } : null
    if (route.path.split('/')[3] === 'settings')
      return {
        title: repo.name,
        subtitle: t('appNav.settingsSubtitle'),
        avatarUrl: repo.avatarUrl,
        ...scoped(sectionGroups(repo.settings)),
        current: route.path.split('/')[4] || 'settings',
        back: { href: repoPath(repo), label: t('appNav.backToRepository') },
      }
    return {
      title: repo.name,
      subtitle: repo.owner,
      avatarUrl: repo.avatarUrl,
      ...scoped(repoGroups(t, repo)),
      current: repoCurrent(route.path),
    }
  }

  function owner(): AppNav | null {
    const org = orgNav.value
    if (!org || !sameName(org.name, String(route.params.owner))) return home('')
    const name = org.name
    const view = String(route.name ?? '')
    if (view.startsWith('org-settings')) {
      const sections = orgSettingsSections(name, org.role)
      if (!sections.length) return home('orgs')
      return {
        title: name,
        subtitle: t('appNav.settingsSubtitle'),
        avatarUrl: org.avatarUrl,
        ...scoped(sectionGroups(sections)),
        current: route.path.split('/')[4] || 'settings',
        back: { href: orgPath(name), label: t('appNav.backToOrganization') },
      }
    }
    return {
      title: name,
      subtitle: t('appNav.organization'),
      avatarUrl: org.avatarUrl,
      ...scoped(orgGroups(t, org)),
      current: OWNER_CURRENT[view],
    }
  }

  const settings = (sections: SettingsSection[], current: string): AppNav => ({
    ...person(),
    subtitle: t('appNav.settingsSubtitle'),
    ...scoped(sectionGroups(sections)),
    current,
    back: { href: '/', label: t('appNav.backToHome') },
  })

  const nav = computed<AppNav | null>(() => {
    const view = String(route.name ?? '')
    if (view === 'not-found' || (isActing() && closedToSession(route))) return null
    if (route.params.name) return repository()
    if (route.params.owner) return user.value ? owner() : null
    if (inAccount.value && user.value)
      return settings(accountSections(opts.hasProvider(), agents.value), LIST_OF[view] ?? view)
    if (route.path.startsWith('/_/admin') && admin.value)
      return settings(adminSections(), view.replace(/^admin-/, ''))
    return view in HOME_PAGES ? home(HOME_PAGES[view]!) : null
  })

  return { nav, search: (_group: string, text: string) => (query.value = text) }
}
