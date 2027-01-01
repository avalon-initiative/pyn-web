import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { orgPath, repoPath, sectionGroups } from '@avalon-initiative/pyn-common-ui'
import type { NavGroup } from '@avalon-initiative/pyn-common-ui'
import type { AppNav } from '../types/nav.types'
import { acting, closedPath, closedToSession, isActing } from './acting.state'
import { useAgentTokens } from './capabilities.state'
import { useT } from './i18n.state'
import { orgNav, repoNav } from './nav-context.state'
import {
  accountSections,
  adminSections,
  globalItems,
  homeGroups,
  homeRepos,
  orgGroups,
  orgSettingsSections,
  repoCurrent,
  repoGroups,
  withoutClosed,
} from './nav.state'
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
  'my-locks': 'locks',
  watching: '',
  people: '',
  announcement: '',
}
const OWNER_CURRENT: Record<string, string> = {
  owner: 'overview',
  'owner-repositories': 'repositories',
  'owner-usage': 'usage',
  'org-members': 'people',
  'org-teams': 'teams',
  'org-team': 'teams',
  'org-audit': 'audit',
}
const LIST_OF: Record<string, string> = { 'token-new': 'tokens', 'agent-new': 'agents' }
// The address may carry any casing; the server answers in lowercase.
const sameName = (a: string, b: string) => canonicalName(a) === canonicalName(b)

/** The rail and sidebar of the open page; null where a page has neither. */
export function useAppNav(opts: {
  route: RouteLocationNormalizedLoaded
  user: Ref<string>
  admin: Ref<boolean>
  hasProvider: () => boolean
  publicHome: boolean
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

  const items = computed(() => {
    const all = globalItems(t, {
      user: user.value,
      locksHeld: locksHeld.value,
      publicHome: opts.publicHome,
    })
    return acting.value ? all.filter((i) => !closedPath(i.href)) : all
  })

  const groupsOf = (groups: NavGroup[]) =>
    acting.value ? withoutClosed(groups, closedPath) : groups

  function home(current: string): AppNav | null {
    if (!user.value) return null
    const repos = homeRepos(sessionRepos.value, recentItems.value, query.value)
    return {
      global: items.value,
      railCurrent: current || undefined,
      alone: true,
      sidebar: {
        title: ownProfile.value.display_name || user.value,
        subtitle: t('appNav.personalAccount'),
        avatarUrl: ownProfile.value.avatar_url,
        groups: groupsOf(homeGroups(t, items.value, repos)),
        current: current || undefined,
      },
    }
  }

  function repository(): AppNav | null {
    const repo = repoNav.value
    const base: AppNav = { global: items.value, railCurrent: 'repos', alone: false }
    const here =
      repo &&
      sameName(repo.owner, String(route.params.owner)) &&
      sameName(repo.name, String(route.params.name))
    // Signed out, a repository that cannot be seen looks like any other page.
    if (!repo || !here || !repo.read) return user.value ? base : null
    if (route.path.split('/')[3] === 'settings')
      return {
        ...base,
        sidebar: {
          title: repo.name,
          subtitle: t('appNav.settingsSubtitle'),
          avatarUrl: repo.avatarUrl,
          groups: groupsOf(sectionGroups(repo.settings)),
          current: route.path.split('/')[4] || 'settings',
          back: { href: repoPath(repo), label: t('appNav.backToRepository') },
        },
      }
    return {
      ...base,
      sidebar: {
        title: repo.name,
        subtitle: repo.owner,
        avatarUrl: repo.avatarUrl,
        groups: groupsOf(repoGroups(t, repo)),
        current: repoCurrent(route.path),
      },
    }
  }

  function owner(): AppNav | null {
    const org = orgNav.value
    if (!org || !sameName(org.name, String(route.params.owner))) return home('')
    const name = org.name
    const view = String(route.name ?? '')
    const base = { global: items.value, railCurrent: 'orgs', alone: true }
    if (view.startsWith('org-settings')) {
      const sections = orgSettingsSections(name, org.role)
      if (!sections.length) return home('orgs')
      const you = orgGroups(t, items.value, org)[0]!
      return {
        ...base,
        sidebar: {
          title: name,
          subtitle: t('appNav.settingsSubtitle'),
          avatarUrl: org.avatarUrl,
          // The first settings group has no heading of its own and would read as the personal pages.
          groups: groupsOf([
            you,
            ...sectionGroups(sections).map((g) => ({
              ...g,
              heading: g.heading ?? t('appNav.settings'),
            })),
          ]),
          current: route.path.split('/')[4] || 'settings',
          back: { href: orgPath(name), label: t('appNav.backToOrganization') },
        },
      }
    }
    return {
      ...base,
      sidebar: {
        title: name,
        subtitle: t('appNav.organization'),
        avatarUrl: org.avatarUrl,
        groups: groupsOf(orgGroups(t, items.value, org)),
        current: OWNER_CURRENT[view],
      },
    }
  }

  function settings(sections: ReturnType<typeof adminSections>, current: string): AppNav {
    return {
      global: items.value,
      alone: false,
      sidebar: {
        title: ownProfile.value.display_name || user.value,
        subtitle: t('appNav.settingsSubtitle'),
        avatarUrl: ownProfile.value.avatar_url,
        groups: groupsOf(sectionGroups(sections)),
        current,
        back: { href: '/', label: t('appNav.backHome') },
      },
    }
  }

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
