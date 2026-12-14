import type {
  AgentAccess,
  AgentForm,
  AgentFormErrors,
  AgentInfo,
  AgentRepo,
  MyLock,
  TokenLevel,
  TokenPermission,
} from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { describeError } from './error.state'
import type { Schemas } from '../api/schema'

const READ: TokenPermission[] = [
  { resource: 'metadata', level: 'read' },
  { resource: 'contents', level: 'read' },
]
const WRITE: TokenPermission[] = [
  { resource: 'metadata', level: 'read' },
  { resource: 'contents', level: 'write' },
  { resource: 'locks', level: 'write' },
]

const sameGrants = (a: Schemas['TokenPermission'][], b: TokenPermission[]) =>
  a.length === b.length &&
  b.every((g) => a.some((x) => x.resource === g.resource && x.level === g.level))

const LEVELS: Record<string, TokenLevel> = { writer: 'write', maintainer: 'write', admin: 'admin' }

/** Repositories the person may give an agent, with their own level in each; owner is not a limit. */
export const agentRepos = (
  repos: { owner: string; name: string; role?: string | null }[],
): AgentRepo[] =>
  repos.map((r) => ({ name: `${r.owner}/${r.name}`, you: LEVELS[r.role ?? ''] ?? 'read' }))

/** The create request for the form's choices; read and write stand for fixed grants. */
export function agentRequest(f: AgentForm): Schemas['CreateTokenRequest'] {
  const grants = { read: READ, write: WRITE, custom: f.permissions, full: [] }[f.access]
  return {
    name: f.name,
    repository_access: f.repositories,
    ...(f.access === 'full' ? { full_access: true } : { permissions: grants }),
    ...(f.expires_at ? { expires_at: f.expires_at } : {}),
    ...(f.never ? { never: true } : {}),
  }
}

function accessOf(t: Schemas['TokenInfo']): AgentAccess {
  if (t.full_access) return 'full'
  if (sameGrants(t.permissions, READ)) return 'read'
  return sameGrants(t.permissions, WRITE) ? 'write' : 'custom'
}

/** One agent for the library, with the locks it holds from the person's lock list. */
export function agentInfo(t: Schemas['TokenInfo'], locks: Schemas['MyLock'][]): AgentInfo {
  const access = accessOf(t)
  return {
    id: t.id,
    name: t.name,
    access,
    ...(access === 'custom' ? { permissions: t.permissions as TokenPermission[] } : {}),
    repositories: t.repository_access as AgentInfo['repositories'],
    locks: locks.filter((l) => l.agent?.id === t.id).map(ownLock),
    created_at: t.created_at,
    expires_at: t.expires_at,
    last_used_at: t.last_used_at,
    revoked_at: t.revoked_at,
  }
}

const ownLock = (l: Schemas['MyLock']): MyLock => ({
  owner: l.owner,
  name: l.name,
  path: l.path,
  acquired_at: l.acquired_at,
  expires_at: l.expires_at,
  agent: l.agent?.name,
})

/** The name field carries a name already in use; any other failure is shown above the form. */
export function agentProblem(e: unknown): { errors?: AgentFormErrors; error?: string } {
  if (e instanceof ApiError && e.code === 'agent_token_exists')
    return { errors: { name: 'You already have a working agent with this name.' } }
  return { error: describeError(e) }
}
