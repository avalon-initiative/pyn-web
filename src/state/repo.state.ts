import { repoSlug } from '@avalon-initiative/pyn-common-ui'
import type { NavGroup, RailRepo, RepoInfo, RepoListItem } from '@avalon-initiative/pyn-common-ui'
import type { RepoDetails } from '../types/repo.types'

export function sortRepos<T extends RepoInfo>(repos: T[]): T[] {
  return [...repos].sort((a, b) => repoSlug(a).localeCompare(repoSlug(b)))
}

/** List rows with the icon, else the owner's avatar; both given even when null, so initials stand in last. */
export function repoRows(repos: RepoDetails[], noRole?: string): RepoListItem[] {
  return repos.map((r) => ({
    ...r,
    role: r.role ?? noRole ?? null,
    icon_url: r.icon_url ?? null,
    owner_avatar_url: r.owner_identity?.avatar_url ?? null,
  }))
}

/** Side rail entries with the same pictures as the rows. */
export const railRepos = (repos: RepoDetails[]): RailRepo[] =>
  repos.map((r) => ({
    owner: r.owner,
    name: r.name,
    iconUrl: r.icon_url ?? null,
    ownerAvatarUrl: r.owner_identity?.avatar_url ?? null,
  }))

export type RepoView = 'all' | 'yours' | 'admin'

const REPO_VIEWS: { id: RepoView; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'yours', label: 'Yours' },
  { id: 'admin', label: 'Admin access' },
]

/** The `?view=` of the Repositories page; anything unknown is All. */
export const repoView = (q: unknown): RepoView => REPO_VIEWS.find((v) => v.id === q)?.id ?? 'all'

export const repoViewNav = (): NavGroup[] => [
  {
    id: 'repositories',
    heading: 'Repositories',
    items: REPO_VIEWS.map((v) => ({
      id: v.id,
      label: v.label,
      href: v.id === 'all' ? '/_/repos' : `/_/repos?view=${v.id}`,
    })),
  },
]

export function inRepoView<T extends RepoInfo>(repos: T[], view: RepoView, user: string): T[] {
  if (view === 'yours') return repos.filter((r) => r.owner === user)
  if (view === 'admin') return repos.filter((r) => r.role === 'admin')
  return repos
}
