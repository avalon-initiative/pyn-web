import { PERMISSION_INFO } from '@avalon-initiative/pyn-common-ui'
import type { Member, RoleGrant, TeamInfo } from '@avalon-initiative/pyn-common-ui'

/** A role change on the access page; `role` null takes the grant away. */
export interface AccessChange {
  kind: 'person' | 'team' | 'base'
  name: string
  role: string | null
}

export interface AccessFacts {
  viewer: string
  members: Member[]
  teams: TeamInfo[]
  grants: RoleGrant[]
  /** The role the changed grant holds now. */
  current: string | null
}

/** The members whose effective role comes from the grant being changed. */
function affected(c: AccessChange, f: AccessFacts): Member[] {
  if (c.kind === 'person') return f.members.filter((m) => m.user === c.name)
  const team = f.teams.find((t) => t.slug === c.name)
  return f.members.filter(
    (m) =>
      m.role === f.current &&
      (c.kind === 'base'
        ? m.source === 'base'
        : m.source === 'team' && team?.members.includes(m.user)),
  )
}

const permissionsOf = (grants: RoleGrant[], role: string | null) =>
  grants.find((g) => g.role === role)?.permissions ?? []

export interface AccessWarning {
  text: string
  /** The viewer's own role is the one changing. */
  own: boolean
}

/** What to confirm before a change to the viewer's own role or to the last admin; null needs no confirmation. */
export function accessWarning(c: AccessChange, f: AccessFacts): AccessWarning | null {
  if (c.role === f.current) return null
  const hit = affected(c, f)
  const to = c.role ?? 'no role from this grant'
  const lostBy = (role: string) =>
    permissionsOf(f.grants, role).filter((p) => !permissionsOf(f.grants, c.role).includes(p))
  const own = hit.find((m) => m.user === f.viewer)
  if (own) {
    const lost = lostBy(own.role)
    const names = lost.map((p) => PERMISSION_INFO[p]?.name ?? p).join(', ')
    const stuck = lost.includes('manage_users')
      ? ' You will not be able to manage access here, or undo this yourself.'
      : ''
    const loses = names ? `You lose, unless another grant gives it: ${names}.` : 'You lose nothing.'
    return {
      own: true,
      text: `This changes your own role from ${own.role} to ${to}. ${loses}${stuck}`,
    }
  }
  const admins = f.members.filter((m) => m.role === 'admin')
  if (c.role !== 'admin' && admins.length && admins.every((m) => hit.includes(m)))
    return {
      own: false,
      text: `This takes the admin role from the last admin (${admins.map((m) => m.user).join(', ')}). Nobody listed here will be able to manage access.`,
    }
  return null
}
