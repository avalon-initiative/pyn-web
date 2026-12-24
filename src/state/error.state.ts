import { formatWait } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import type { Translate } from '../types/i18n.types'
import { translate } from './i18n.state'

// One message per code; a code with no entry shows the server's own English text.
const FRIENDLY: Record<string, (t: Translate) => string> = {
  repo_not_found: (t) => t('errors.repoNotFound'),
  repo_exists: (t) => t('errors.repoExists'),
  invalid_repo_name: (t) => t('errors.invalidRepoName'),
  path_not_found: (t) => t('errors.pathNotFound'),
  not_namespace_owner: (t) => t('errors.notNamespaceOwner'),
  invalid_verification: (t) => t('errors.invalidVerification'),
  server_admin_required: (t) => t('errors.serverAdminRequired'),
  account_owns_resources: (t) => t('errors.accountOwnsResources'),
  user_not_found: (t) => t('errors.userNotFound'),
  user_exists: (t) => t('errors.userExists'),
  invalid_invite: (t) => t('errors.invalidInvite'),
  server_invitation_not_found: (t) => t('errors.serverInvitationNotFound'),
  email_already_confirmed: (t) => t('errors.emailAlreadyConfirmed'),
  email_verification_off: (t) => t('errors.emailVerificationOff'),
  org_not_found: (t) => t('errors.orgNotFound'),
  not_org_owner: (t) => t('errors.notOrgOwner'),
  not_org_member: (t) => t('errors.notOrgMember'),
  org_not_empty: (t) => t('errors.orgNotEmpty'),
  user_not_org_member: (t) => t('errors.userNotOrgMember'),
  already_org_member: (t) => t('errors.alreadyOrgMember'),
  org_member_not_found: (t) => t('errors.orgMemberNotFound'),
  team_not_found: (t) => t('errors.teamNotFound'),
  team_member_not_found: (t) => t('errors.teamMemberNotFound'),
  not_org_repo: (t) => t('errors.notOrgRepo'),
  creation_rule_not_found: (t) => t('errors.creationRuleNotFound'),
  owner_frozen: (t) => t('errors.ownerFrozen'),
  repo_storage_limit_reached: (t) => t('errors.repoStorageLimitReached'),
  already_invited: (t) => t('errors.alreadyInvited'),
  org_invitation_not_found: (t) => t('errors.orgInvitationNotFound'),
  member_limit_reached: (t) => t('errors.memberLimitReached'),
  second_factor_invalid: (t) => t('errors.secondFactorInvalid'),
  passkey_invalid: (t) => t('errors.passkeyGeneric'),
  passkey_ceremony_expired: (t) => t('errors.passkeyCeremonyExpired'),
  passkey_not_registered: (t) => t('errors.passkeyNotRegistered'),
  passkey_user_handle_mismatch: (t) => t('errors.passkeyNotRegistered'),
  passkey_origin_not_allowed: (t) => t('errors.passkeyAddress'),
  passkey_rp_id_mismatch: (t) => t('errors.passkeyAddress'),
  passkey_user_verification_required: (t) => t('errors.passkeyUserVerificationRequired'),
  passkey_counter_regressed: (t) => t('errors.passkeyCounterRegressed'),
  passkey_challenge_mismatch: (t) => t('errors.passkeyGeneric'),
  passkey_signature_invalid: (t) => t('errors.passkeyGeneric'),
  passkey_replayed: (t) => t('errors.passkeyGeneric'),
  passkey_already_registered: (t) => t('errors.passkeyGeneric'),
  passkey_not_found: (t) => t('errors.passkeyNotFound'),
  factor_not_found: (t) => t('errors.factorNotFound'),
  secret_key_required: (t) => t('errors.secretKeyRequired'),
  passkeys_unavailable: (t) => t('errors.passkeysUnavailable'),
  fresh_check_required: (t) => t('errors.freshCheckRequired'),
  two_factor_enrolment_required: (t) => t('errors.twoFactorEnrolmentRequired'),
  access_session_not_allowed: (t) => t('errors.accessSessionNotAllowed'),
  access_session_ended: (t) => t('errors.accessSessionEnded'),
  web_session_required: (t) => t('errors.webSessionRequired'),
  access_session_not_found: (t) => t('errors.accessSessionNotFound'),
  account_inactive: (t) => t('errors.accountInactive'),
  last_org_owner: (t) => t('errors.lastOrgOwner'),
  pull_request_not_found: (t) => t('errors.pullRequestNotFound'),
  pull_request_exists: (t) => t('errors.pullRequestExists'),
  pull_request_not_open: (t) => t('errors.pullRequestNotOpen'),
  pull_request_draft: (t) => t('errors.pullRequestDraft'),
  pull_head_moved: (t) => t('errors.pullHeadMoved'),
  pull_approvals_required: (t) => t('errors.pullApprovalsRequired'),
  pull_changes_requested: (t) => t('errors.pullChangesRequested'),
  review_not_found: (t) => t('errors.reviewNotFound'),
  review_thread_not_found: (t) => t('errors.reviewThreadNotFound'),
  pull_locks_held: (t) => t('errors.pullLocksHeld'),
  review_required: (t) => t('errors.reviewRequired'),
  policy_changed: (t) => t('errors.policyChanged'),
  merge_conflict: (t) => t('errors.mergeConflict'),
  merge_stale: (t) => t('errors.mergeStale'),
  tag_not_found: (t) => t('errors.tagNotFound'),
  tag_exists: (t) => t('errors.tagExists'),
  not_fast_forward: (t) => t('errors.notFastForward'),
  announcement_not_found: (t) => t('errors.announcementNotFound'),
}

/** The server words it `"admin" is reserved and ...`; falls back to a generic subject. */
function reservedName(e: ApiError, t: Translate): string {
  const name = /^"(.*)" is reserved/.exec(e.message)?.[1]
  return name === undefined ? t('errors.reservedGeneric') : t('errors.reservedNamed', { name })
}

/** A refused password sign-in says the credentials are wrong without saying which one. */
export function describeSignInError(e: unknown, t: Translate = translate): string {
  if (e instanceof ApiError && e.code === 'unauthenticated') return t('errors.wrongCredentials')
  return describeError(e, t)
}

/** The message for an error; a server fault (5xx) adds the id that finds it in the server's logs. */
export function describeError(e: unknown, t: Translate = translate): string {
  const message = errorText(e, t)
  if (!(e instanceof ApiError) || e.status < 500 || !e.requestId) return message
  return t('errors.withReference', { message, id: e.requestId })
}

// By the error's code, else the server's own text.
function errorText(e: unknown, t: Translate): string {
  if (e instanceof ApiError && e.code === 'too_many_attempts')
    return t('errors.tooManyAttempts', { wait: formatWait(e.retryAfter) })
  if (e instanceof ApiError && e.code === 'reserved_name') return reservedName(e, t)
  if (e instanceof ApiError)
    return (Object.hasOwn(FRIENDLY, e.code) ? FRIENDLY[e.code](t) : undefined) ?? e.message
  return t('errors.unreachable', { reason: e instanceof Error ? e.message : String(e) })
}
