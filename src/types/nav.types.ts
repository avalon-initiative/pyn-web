import type { NavGroup, OrgRole } from '@avalon-initiative/pyn-common-ui'
import type { SettingsSection } from '@avalon-initiative/pyn-common-ui'

/** The sidebar of the open page. */
export interface AppNav {
  title: string
  subtitle?: string
  avatarUrl?: string | null
  groups: NavGroup[]
  current?: string
  back?: { href: string; label: string }
}

/** What a repository page knows about its repository. */
export interface RepoNav {
  owner: string
  name: string
  avatarUrl: string | null
  /** The viewer may read the repository. */
  read: boolean
  issues?: boolean
  openIssues?: number
  milestones?: boolean
  settings: SettingsSection[]
}

/** What an owner page knows about an organization. */
export interface OrgNav {
  name: string
  role?: OrgRole | null
  avatarUrl?: string | null
}
