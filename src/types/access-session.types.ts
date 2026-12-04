import type {
  AccessSessionInfo,
  AccessSessionReason,
  AccessSessionState,
  ActiveAccessSession,
} from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'

const REASONS: AccessSessionReason[] = [
  'abuse_report',
  'security_incident',
  'support_request',
  'legal_request',
  'other',
]
const reason = (r: AccessSessionReason): AccessSessionReason => (REASONS.includes(r) ? r : 'other')
const STATES: AccessSessionState[] = ['active', 'ended', 'expired']

/** The wire session with `reason` and `state` narrowed to the library's unions; unknown values degrade to `other` and `ended`. */
export function toAccessSession(s: Schemas['AccessSessionInfo']): AccessSessionInfo {
  return {
    ...s,
    reason: reason(s.reason),
    state: STATES.includes(s.state as AccessSessionState)
      ? (s.state as AccessSessionState)
      : 'ended',
  }
}

export function toActiveSession(s: Schemas['ActiveAccessSession']): ActiveAccessSession {
  return {
    id: s.id,
    admin: s.admin,
    reason: reason(s.reason),
    notes: s.notes,
    started_at: s.started_at,
    expires_at: s.expires_at,
  }
}
