import type { NavGroup, NavItem, OrgRole } from '@avalon-initiative/pyn-common-ui'
import type { SettingsSection } from '@avalon-initiative/pyn-common-ui'

/** The rail and sidebar of the open page. */
export interface AppNav {
  /** Destinations across the server. */
  global: NavItem[]
  railCurrent?: string
  /** Without it the page shows the rail alone. */
  sidebar?: {
    title: string
    subtitle?: string
    avatarUrl?: string | null
    groups: NavGroup[]
    current?: string
    back?: { href: string; label: string }
  }
  /** The sidebar holds the global destinations, so the rail shows only when it is collapsed. */
  alone: boolean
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
