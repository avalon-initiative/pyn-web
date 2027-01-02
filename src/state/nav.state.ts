import {
  accountNavItems,
  adminNavItems,
  blobPath,
  orgPath,
  orgSettingsNav,
  orgSettingsPath,
  orgTabs,
  repoPath,
  repoSettingsNav,
  repoSettingsPath,
  repoShellTabs,
  repoSlug,
} from '@avalon-initiative/pyn-common-ui'
import type {
  NavGroup,
  NavItem,
  RecentItem,
  RepoRef,
  RepoShellTab,
  SettingsSection,
} from '@avalon-initiative/pyn-common-ui'
import type { OrgNav, RepoNav } from '../types/nav.types'
import type { Translate } from '../types/i18n.types'
import { POLICY_PATH } from './policy.state'
import { withOrgWebhooks, withRepoTabs, withRepoWebhooks } from './repo-tabs.state'

/** Repository pages with no tabs; the others belong to the code. */
const NOT_CODE = new Set(['issues', 'epics', 'milestones', 'labels', 'insights', 'settings'])
const HOME_REPOS = 10

/** The tabs of the code pages. */
export const codeTabs = (permissions: string[], isOwner: boolean): RepoShellTab[] =>
  withRepoTabs(repoShellTabs(permissions, isOwner)).filter((t) => t.section !== 'settings')

const sectionOf = (path: string) => path.split('/')[3] ?? ''
export const isCodePage = (path: string) => !NOT_CODE.has(sectionOf(path))

/** The id of the repository sidebar item the address is under. */
export function repoCurrent(path: string): string {
  if (path.endsWith(`/blob/${POLICY_PATH}`)) return 'policy'
  return isCodePage(path) ? 'code' : sectionOf(path)
}

export function repoSettingsSections(opts: {
  target: RepoRef
  permissions: string[]
  isOwner: boolean
  serverAdmin: boolean
}): SettingsSection[] {
  const { target, permissions, isOwner, serverAdmin } = opts
  // Invitations are managed on Collaborators and teams.
  const items = repoSettingsNav(permissions, isOwner, { serverAdmin }).filter(
    (i) => i.section !== 'invites',
  )
  return withRepoWebhooks(items, permissions).map((i) => ({
    id: i.section,
    label: i.label,
    group: i.group,
    icon: i.icon,
    href: repoSettingsPath(target, i.section),
  }))
}

export const orgSettingsSections = (name: string, role: OrgNav['role']): SettingsSection[] =>
  withOrgWebhooks(orgSettingsNav(role)).map((i) => ({
    id: i.section,
    label: i.label,
    group: i.group,
    icon: i.icon,
    href: orgSettingsPath(name, i.section),
  }))

const ACCOUNT_ICONS: Record<string, string> = {
  'profile-settings': 'user',
  emails: 'mail',
  username: 'user',
  password: 'lock',
  keys: 'key',
  tokens: 'key',
  agents: 'key',
  identities: 'link',
  security: 'shield',
  'delete-account': 'trash',
}

export function accountSections(hasProvider: boolean, hasAgents: boolean): SettingsSection[] {
  return [
    { id: 'profile-settings', label: 'Profile', href: '/_/settings/profile' },
    { id: 'emails', label: 'Email addresses', href: '/_/settings/emails' },
    { id: 'username', label: 'Username', href: '/_/settings/username' },
    ...accountNavItems(hasProvider).flatMap((item) =>
      item.id === 'tokens' && hasAgents
        ? [item, { id: 'agents', label: 'Agents', href: '/_/settings/agents' }]
        : [item],
    ),
    { id: 'security', label: 'Security', href: '/_/settings/security' },
    { id: 'delete-account', label: 'Delete account', href: '/_/settings/delete' },
  ].map((s) => ({ ...s, icon: ACCOUNT_ICONS[s.id] }))
}

const ADMIN_ICONS: Record<string, string> = {
  accounts: 'users',
  invitations: 'mail',
  access: 'shield',
  audit: 'list',
  webhooks: 'link',
  'two-factor': 'key',
  'access-sessions': 'eye',
  owners: 'building',
  announcements: 'bell',
}

export function adminSections(): SettingsSection[] {
  const [accounts, ...others] = adminNavItems()
  return [
    accounts!,
    { id: 'invitations', label: 'Invitations', href: '/_/admin/invitations' },
    ...others,
    { id: 'two-factor', label: 'Two-factor', href: '/_/admin/two-factor' },
    { id: 'access-sessions', label: 'Access sessions', href: '/_/admin/access-sessions' },
    { id: 'owners', label: 'Owners', href: '/_/admin/owners' },
    { id: 'announcements', label: 'Announcements', href: '/_/admin/announcements' },
  ].map((s) => ({ ...s, icon: ADMIN_ICONS[s.id] }))
}

/** Your own pages: the list on pages about the whole server, the pinned row everywhere else. */
export function personalItems(
  t: Translate,
  opts: {
    locksHeld: number
    /** False on a server without the lists of your issues and pull requests. */
    work?: boolean
    issues?: number
    pulls?: number
  },
): NavItem[] {
  const home = { id: 'home', label: t('appNav.home'), href: '/', icon: 'home' }
  // A count is text, as the library drops a numeric 0.
  const counted = (count: number | undefined, label: (count: number) => string) =>
    count === undefined ? {} : { badge: String(count), badgeLabel: label(count) }
  const work = [
    {
      id: 'you-issues',
      label: t('appNav.myIssues'),
      href: '/_/issues',
      icon: 'issue',
      ...counted(opts.issues, (count) => t('appNav.myIssueCount', { count }, count)),
    },
    {
      id: 'you-pulls',
      label: t('appNav.myPulls'),
      href: '/_/pulls',
      icon: 'pull-request',
      ...counted(opts.pulls, (count) => t('appNav.myPullCount', { count }, count)),
    },
  ]
  return [
    home,
    ...(opts.work === false ? [] : work),
    {
      id: 'locks',
      label: t('appNav.myLocks'),
      href: '/_/locks',
      icon: 'lock',
      ...counted(opts.locksHeld, (count) => t('appNav.lockCount', { count }, count)),
    },
  ]
}

/** The destinations across the server, listed on the pages about all of it. */
export const browseItems = (t: Translate): NavItem[] => [
  { id: 'repos', label: t('appNav.repositories'), href: '/_/repos', icon: 'repo' },
  { id: 'orgs', label: t('appNav.organizations'), href: '/_/orgs', icon: 'building' },
  { id: 'explore', label: t('appNav.explore'), href: '/_/explore', icon: 'globe' },
]

/** The recently opened repositories first, then the rest. */
export function homeRepos(repos: RepoRef[], recent: RecentItem[], query: string): NavItem[] {
  const opened = recent.filter((r) => r.kind === 'repository').map((r) => r.label)
  const rank = (slug: string) => opened.indexOf(slug) + 1 || opened.length + 1
  const slugs = repos.map(repoSlug).sort((a, b) => rank(a) - rank(b))
  return (query.trim() ? slugs : slugs.slice(0, HOME_REPOS)).map((slug) => {
    const [owner, name] = slug.split('/') as [string, string]
    return { id: slug, label: slug, href: repoPath({ owner, name }), icon: 'repo' }
  })
}

export function homeGroups(t: Translate, repos: NavItem[]): NavGroup[] {
  const groups: NavGroup[] = [
    { id: 'browse', heading: t('appNav.browseHeading'), items: browseItems(t) },
  ]
  if (repos.length)
    groups.push({
      id: 'recent',
      heading: t('appNav.recentHeading'),
      items: repos,
      searchable: true,
    })
  return groups
}

const later = (id: string, label: string, icon: string): NavItem => ({
  id,
  label,
  icon,
  href: '',
  later: true,
})

const popOut = (sections: SettingsSection[]): NavItem[] | undefined =>
  sections.length > 1
    ? sections.map((s) => ({ id: `settings:${s.id}`, label: s.label, href: s.href }))
    : undefined

/** The Planning item and its pages; Boards stays beside it until it exists, as a pop-out cannot mark it. */
function planning(t: Translate, repo: RepoNav): NavItem[] {
  const boards = later('boards', t('appNav.boards'), 'board')
  if (!repo.issues) return [boards]
  const page = (id: string, label: string, icon: string): NavItem => ({
    id,
    label,
    href: repoPath(repo, id),
    icon,
  })
  const count = {
    badge: repo.openIssues,
    badgeLabel: t('appNav.issueCount', { count: repo.openIssues ?? 0 }),
  }
  const children: NavItem[] = [{ ...page('issues', t('appNav.issues'), 'issue'), ...count }]
  children.push(page('epics', t('appNav.epics'), 'issue'))
  if (repo.milestones) children.push(page('milestones', t('appNav.milestones'), 'milestone'))
  children.push(page('labels', t('appNav.labels'), 'tag'))
  const item = { ...page('issues', t('appNav.planning'), 'calendar'), id: 'planning', ...count }
  return [{ ...item, children }, boards]
}

export function repoGroups(t: Translate, repo: RepoNav): NavGroup[] {
  if (!repo.read) return []
  const at = (section?: string) => repoPath(repo, section)
  const groups: NavGroup[] = [
    {
      id: 'code',
      items: [
        { id: 'code', label: t('appNav.code'), href: at(), icon: 'code' },
        ...planning(t, repo),
      ],
    },
    {
      id: 'build',
      heading: t('appNav.buildHeading'),
      items: [later('pipelines', t('appNav.pipelines'), 'pipeline')],
    },
    {
      id: 'understand',
      heading: t('appNav.understandHeading'),
      items: [
        { id: 'insights', label: t('appNav.insights'), href: at('insights'), icon: 'insights' },
        {
          id: 'policy',
          label: t('appNav.policy'),
          href: blobPath(repo, POLICY_PATH),
          icon: 'shield',
        },
      ],
    },
  ]
  const first = repo.settings[0]
  if (first)
    groups.push({
      id: 'manage',
      heading: t('appNav.manageHeading'),
      items: [
        {
          id: 'settings',
          label: t('appNav.settings'),
          href: first.href,
          icon: 'settings',
          children: popOut(repo.settings),
        },
      ],
    })
  return groups
}

export function orgGroups(t: Translate, org: OrgNav): NavGroup[] {
  const may = new Set(orgTabs(org.role).map((tab) => tab.section))
  const item = (id: string, label: string, section: string, icon: string): NavItem => ({
    id,
    label,
    href: orgPath(org.name, section),
    icon,
  })
  const groups: NavGroup[] = [
    {
      id: 'org',
      items: [
        item('overview', t('appNav.overview'), '', 'building'),
        item('repositories', t('appNav.repositories'), 'repositories', 'repo'),
      ],
    },
    {
      id: 'work',
      heading: t('appNav.workHeading'),
      items: [
        later('issues', t('appNav.issues'), 'issue'),
        org.boards
          ? item('boards', t('appNav.boards'), 'boards', 'board')
          : later('boards', t('appNav.boards'), 'board'),
        ...(org.milestones
          ? [item('milestones', t('appNav.milestones'), 'milestones', 'milestone')]
          : []),
      ],
    },
  ]
  if (may.has('teams'))
    groups.push({
      id: 'people',
      heading: t('appNav.peopleHeading'),
      items: [
        ...(org.directory ? [item('directory', t('appNav.directory'), 'directory', 'list')] : []),
        item('teams', t('appNav.teams'), 'teams', 'users'),
        item('people', t('appNav.people'), 'members', 'user'),
      ],
    })
  if (may.has('settings')) {
    const settings = orgSettingsSections(org.name, org.role)
    groups.push({
      id: 'manage',
      heading: t('appNav.manageHeading'),
      items: [
        item('usage', t('appNav.usage'), 'usage', 'database'),
        item('audit', t('appNav.audit'), 'audit', 'list'),
        {
          ...item('settings', t('appNav.settings'), 'settings', 'settings'),
          children: popOut(settings),
        },
      ],
    })
  }
  return groups
}

/** Drops what `closed` refuses, among items and their pop-outs. */
export function withoutClosed(groups: NavGroup[], closed: (path: string) => boolean): NavGroup[] {
  const kept = (items: NavItem[]) => items.filter((i) => !i.href || !closed(i.href))
  return groups
    .map((g) => ({
      ...g,
      items: kept(g.items).map((i) => (i.children ? { ...i, children: kept(i.children) } : i)),
    }))
    .filter((g) => g.items.length)
}
