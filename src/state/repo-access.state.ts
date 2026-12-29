import { isOrgOwner } from '@avalon-initiative/pyn-common-ui'
import type { OrgInfo } from '@avalon-initiative/pyn-common-ui'
import { isActing } from './acting.state'
import { EDIT_POLICY } from './policy.state'

export const MANAGE_ROLES = 'manage_roles'

/** Anyone may read a public repository, signed in or not, whatever role they hold. */
export const readerPermissions = (permissions: string[], visibility: string) =>
  visibility === 'public' && !permissions.includes('read') ? ['read', ...permissions] : permissions

// A public repository gives everyone `read`, so only more than that shows a role there.
export const hasRole = (permissions: string[], visibility: string | undefined) =>
  permissions.some((p) => p !== 'read' || visibility === 'private')

export const isRepoOwner = (owner: string, user: string, org: OrgInfo | null) =>
  !isActing() && (owner === user || isOrgOwner(org))

// An access session reads and acts in a repository but never decides who reaches it or whether it exists.
const WITHHELD = ['manage_users', MANAGE_ROLES]
export const sessionPermissions = (permissions: string[]) =>
  isActing() ? permissions.filter((p) => !WITHHELD.includes(p)) : permissions

/** Settings holds owner-only sections and the policy link; server administrators reach Storage. */
export const canOpenSettings = (permissions: string[], owner: boolean, admin = false) =>
  owner || admin || permissions.includes(EDIT_POLICY)

export const canSeeBreakdown = (permissions: string[], admin: boolean) =>
  admin || permissions.includes(MANAGE_ROLES)

export const canSetCap = (owner: boolean, admin: boolean) => owner || admin

/** The storage section is for those who may set the cap or read the breakdown. */
export const canSeeStorage = (permissions: string[], owner: boolean, admin = false) =>
  canSetCap(owner, admin) || canSeeBreakdown(permissions, admin)
