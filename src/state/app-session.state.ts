import { onUnmounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { Router } from 'vue-router'
import type * as accessApi from '../api/access-sessions'
import type * as deletionApi from '../api/account-deletion'
import type * as adminApi from '../api/admin'
import type * as authApi from '../api/auth'
import { ApiError } from '../api/client'
import { describeError } from './error.state'
import { toActiveSession } from '../types/access-session.types'
import type { AccountMe } from '../types/admin.types'
import type { Session } from '../types/auth.types'
import {
  accessEnded,
  announceAccessChange,
  checkIdentity,
  clearActing,
  isActing,
  onAccessChange,
  onStaleIdentity,
  setLeaving,
  startActing,
} from './acting.state'
import { useAction } from './action.state'
import { freshPrompt } from './fresh.state'
import { ownProfile } from './own-profile.state'
import { forgetReturnPath, keepReturnPath, passwordChangeRequired } from './password-change.state'
import { onPendingDeletion } from './pending.state'
import { setRecentUser } from './recent.state'
import { startRefresh } from './refresh.state'
import { loadSecurityNotice, resetSecurityNotice } from './security-notice.state'
import { clearSessionData, startSessionRefresh } from './session-data.state'
import { LOGIN_PATH } from './sign-in.state'
import type { SignInFormState } from './sign-in-form.state'
import { clearPrivateStorage, reloadAt } from './sign-out.state'
import { loadTopBar, resetTopBar } from './top-bar.state'
import { twoFactorDue } from './two-factor.state'

export type AppSessionApi = Pick<typeof accessApi, 'leaveAccessSession'> &
  Pick<typeof deletionApi, 'fetchDeletionStatus' | 'restoreAccount'> &
  Pick<typeof adminApi, 'fetchMe'> &
  Pick<typeof authApi, 'signOut'>

/** Who the page belongs to: signing in and out, access sessions, pending deletion and following other tabs. */
export function useAppSession(opts: {
  api: AppSessionApi
  router: Router
  user: Ref<string>
  admin: Ref<boolean>
  form: SignInFormState
}) {
  const { api, router, user, admin, form } = opts
  const deletion = ref<deletionApi.AccountDeletionStatus | null>(null)
  const recoveryDays = ref<number | undefined>()

  /** Loads the page again, so it shows whoever the browser now is. */
  const reload = () => reloadAt(window.location.href)
  const verifyIdentity = () => checkIdentity(api.fetchMe, () => user.value, reload)

  function startRefreshes() {
    // Catches a tab that missed another tab's announcement.
    const identity = startRefresh(verifyIdentity, { focus: true, focusGap: 5_000 })
    const stop = startSessionRefresh()
    return () => {
      identity.stop()
      stop()
    }
  }

  let stopRefresh = () => {}
  watch([user, accessEnded], ([name, ended], [before]) => {
    // A visit to someone's account leaves nothing in this browser's recent list.
    setRecentUser(isActing() ? '' : (name ?? ''))
    if (name === before && !ended) return
    stopRefresh()
    if (name && !ended) {
      stopRefresh = startRefreshes()
      void loadTopBar()
    } else {
      stopRefresh = () => {}
      clearSessionData()
      resetTopBar()
    }
  })
  onUnmounted(() => stopRefresh())

  const expire = () => {
    clearPrivateStorage()
    twoFactorDue.value = null
    resetSecurityNotice()
    form.challenge.value = null
    deletion.value = null
    freshPrompt.value?.settle(false)
    user.value = ''
    admin.value = false
    passwordChangeRequired.value = false
    forgetReturnPath()
    ownProfile.value = {}
    clearActing()
  }

  /** Reads the admin flag before the user is set, so admin pages do not flash as not found. */
  async function begin(name: string, mustChangePassword?: boolean) {
    const seen = await api.fetchMe().catch(() => null)
    if (seen?.access_session) return beginActing(seen, seen.access_session)
    if (accessEnded.value) return
    if (mustChangePassword !== undefined) passwordChangeRequired.value = mustChangePassword
    const status = await api.fetchDeletionStatus().catch((e) => {
      // The browser holds an access session that can no longer even say so: leaving it is the way out.
      if (e instanceof ApiError && e.code === 'access_session_not_allowed') accessEnded.value = true
      return null
    })
    if (accessEnded.value) return
    recoveryDays.value = status?.window_days
    deletion.value = status?.pending ? status : null
    const me = deletion.value ? null : seen
    admin.value = me?.admin === true
    twoFactorDue.value = me?.two_factor_required ?? null
    ownProfile.value = me?.profile ?? {}
    user.value = name
    form.setupUsername.value = ''
    if (!deletion.value) void loadSecurityNotice()
    if (passwordChangeRequired.value) {
      keepReturnPath(router.currentRoute.value)
      await router.push({ name: 'password' })
    }
  }

  /** Shows the account acted as; none of its security or settings reads are open to the session. */
  function beginActing(me: AccountMe, session: NonNullable<AccountMe['access_session']>) {
    startActing(me.user, toActiveSession(session), session.csrf_token)
    admin.value = false
    twoFactorDue.value = null
    passwordChangeRequired.value = false
    deletion.value = null
    ownProfile.value = me.profile ?? {}
    user.value = me.user
  }

  const leaving = useAction()
  /** Returns to the administrator's own account; the buttons stay busy until the page has loaded. */
  async function leaveAccess() {
    leaving.busy.value = true
    leaving.error.value = ''
    setLeaving(true)
    try {
      await api.leaveAccessSession()
    } catch (e) {
      setLeaving(false)
      leaving.error.value = describeError(e)
      leaving.busy.value = false
      return
    }
    announceAccessChange()
    reloadAt(router.resolve('/_/admin/access-sessions').href)
  }

  const beginSession = (s: Session) => begin(s.user, s.password_change_required === true)

  /** A sign-in made on this page, which the other tabs have to follow. */
  function signedIn(s: Session) {
    announceAccessChange()
    return beginSession(s)
  }

  const restore = () =>
    form.attempt(async () => {
      await api.restoreAccount()
      deletion.value = null
      await begin(user.value)
    })

  const loadSignIn = () => reloadAt(router.resolve(LOGIN_PATH).href)

  /** Drops everything of the signed-out session and loads the sign-in page as a new page. */
  function forget() {
    announceAccessChange(true)
    expire()
    loadSignIn()
  }

  const signOutError = ref('')
  async function leave() {
    signOutError.value = ''
    try {
      await api.signOut()
    } catch (e) {
      // A 401 means there is no session left to end.
      if (!(e instanceof ApiError && e.status === 401)) {
        signOutError.value = `Signing out failed, so you are still signed in. ${describeError(e)}`
        return
      }
    }
    forget()
  }

  onPendingDeletion(async () => {
    if (user.value && !deletion.value) {
      const status = await api.fetchDeletionStatus().catch(() => null)
      if (status?.pending) deletion.value = status
    }
  })
  // A reload would leave a signed-out tab on whatever public page it showed.
  onAccessChange((signedOut) => (signedOut && user.value ? loadSignIn() : reload()))
  onStaleIdentity(() => void verifyIdentity().catch(() => undefined))
  onUnmounted(() => {
    onAccessChange(null)
    onStaleIdentity(null)
    onPendingDeletion(null)
  })

  return {
    deletion,
    recoveryDays,
    leaving,
    signOutError,
    expire,
    beginSession,
    signedIn,
    restore,
    forget,
    leave,
    leaveAccess,
  }
}
