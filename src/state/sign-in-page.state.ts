import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import type {
  RegisterForm,
  SecondFactorForm,
  SecondFactorMethod,
  SignInForm,
} from '@avalon-initiative/pyn-common-ui'
import type { SignInView } from '@avalon-initiative/pyn-common-ui'
import type * as authApi from '../api/auth'
import type { RegistrationInfo, Session, SignInOptions } from '../types/auth.types'
import { inviteFromAddress, withoutInvite } from './invite-link.state'
import { canonicalName } from './name.state'
import { usePageTitle } from './page-title.state'
import { describeSignInError } from './error.state'
import { rememberedUser, rememberUser } from './remember.state'
import { focusFirstField, isSignInRoute, openSignedOut, safeReturnTo } from './sign-in.state'
import type { SessionView } from './sign-in.state'
import { joinedByInvite } from './welcome.state'
import type { SignInFormState } from './sign-in-form.state'
import { needsSecondFactor } from './two-factor.state'
import { getPasskey, passkeysSupported } from './webauthn.state'

export type SignInApi = Pick<
  typeof authApi,
  | 'beginPasskeySignIn'
  | 'fetchRegistration'
  | 'fetchSignInOptions'
  | 'finishPasskeySignIn'
  | 'register'
  | 'resendVerification'
  | 'signIn'
>

/** The sign-in and sign-up pages, and which pages a signed-out visitor sees. */
export function useSignInPage(opts: {
  api: SignInApi
  route: RouteLocationNormalizedLoaded
  router: Router
  form: SignInFormState
  user: Ref<string>
  ready: Ref<boolean>
  accessMode: Ref<string | undefined>
  /** Whether the build has a signed-out home page. */
  home: boolean
  signedIn: (s: Session) => Promise<unknown>
}) {
  const { api, route, router, form, user, ready, signedIn } = opts
  const { attempt, ceremony, challenge, error, notice, pendingUser, typedName } = form
  const remember = ref(!!rememberedUser())
  const staySignedIn = ref(false)
  const registration = ref<RegistrationInfo | null>(null)
  const signInOptions = ref<SignInOptions | null>(null)
  const resent = ref(false)

  const sessionView = computed<SessionView>(() => ({
    signedIn: !!user.value,
    privateServer: opts.accessMode.value === 'private',
    home: opts.home,
    registration: ['open', 'invite'].includes(registration.value?.registration ?? ''),
  }))
  const shownSignedOut = computed(() => openSignedOut(route, sessionView.value))
  const signInPage = computed(() => ready.value && !user.value && isSignInRoute(route))
  const returnTo = computed(() => safeReturnTo(route.query.return_to) ?? '/')
  const inviteCode = ref<string>()
  watch(
    () => route.fullPath,
    () => {
      const code = isSignInRoute(route) ? inviteFromAddress(route) : undefined
      if (!code) return
      inviteCode.value = code
      void router.replace(withoutInvite(route))
    },
    { immediate: true },
  )
  const signInMain = ref<HTMLElement>()
  const signUpView = computed(() => route.name === 'signup')
  usePageTitle(
    () => route,
    computed(() =>
      signInPage.value ? (signUpView.value ? 'Create an Account' : 'Sign In') : undefined,
    ),
  )
  watch(
    [signInPage, () => !!challenge.value],
    () => {
      if (signInPage.value) focusFirstField(signInMain.value)
    },
    { flush: 'post' },
  )

  /** Keeps the address on /login or /signup as the form switches, with return_to. */
  function syncView(view: SignInView) {
    const name = view === 'register' ? 'signup' : 'login'
    if (route.name !== name) void router.replace({ name, query: route.query })
  }

  /** The sign-in page's options; an uninitialised server refuses them, so they are read again after setup. */
  async function loadOptions() {
    registration.value = await api.fetchRegistration().catch(() => null)
    signInOptions.value = await api.fetchSignInOptions().catch(() => null)
  }

  const passkeysOffered = computed(() => !!signInOptions.value?.passkeys && passkeysSupported())
  const challengeMethods = ref<SecondFactorMethod[]>()
  /** What the account can pass the second step with; undefined when the server did not say. */
  const secondFactorMethods = computed(() =>
    challengeMethods.value?.filter((m) => m !== 'passkey' || passkeysSupported()),
  )

  const submitSignIn = (credentials: SignInForm) =>
    attempt(
      async () => {
        pendingUser.value = credentials.username
        try {
          await signedIn(await api.signIn(credentials))
          rememberUser(credentials.username, remember.value)
        } catch (e) {
          if (!needsSecondFactor(e)) throw e
          challengeMethods.value = e.methods
          challenge.value = credentials
        }
      },
      (e) => describeSignInError(e),
    )

  const submitChallenge = (second: SecondFactorForm) =>
    attempt(
      async () => {
        if (!challenge.value) return
        await signedIn(await api.signIn(challenge.value, second.code.trim()))
        rememberUser(challenge.value.username, remember.value)
        challenge.value = null
      },
      (e) => describeSignInError(e),
    )

  const signInWithPasskey = () =>
    attempt(() =>
      ceremony(async () => {
        const begun = await api.beginPasskeySignIn(challenge.value?.username)
        const session = await api.finishPasskeySignIn(
          begun.ceremony,
          await getPasskey(begun.public_key),
          staySignedIn.value,
        )
        challenge.value = null
        await signedIn(session)
      }),
    )

  const join = (details: RegisterForm) =>
    attempt(async () => {
      if (form.refuseName(details.username)) return
      typedName.value = canonicalName(details.username)
      const named = { ...details, username: typedName.value }
      pendingUser.value = named.username
      const { status } = await api.register(named)
      if (status === 'active') {
        const session = await api.signIn(named)
        joinedByInvite.value = !!named.invite
        await signedIn(session)
      } else
        notice.value = {
          status: status === 'disabled' ? 'account_disabled' : status,
          user: named.username,
        }
    })

  const resend = (email: string) =>
    attempt(async () => {
      resent.value = false
      await api.resendVerification(email)
      resent.value = true
    })

  function dismissNotice() {
    notice.value = null
    resent.value = false
    error.value = ''
  }

  return {
    remember,
    staySignedIn,
    registration,
    signInOptions,
    resent,
    sessionView,
    shownSignedOut,
    signInPage,
    returnTo,
    inviteCode,
    signInMain,
    signUpView,
    passkeysOffered,
    secondFactorMethods,
    syncView,
    loadOptions,
    submitSignIn,
    submitChallenge,
    signInWithPasskey,
    join,
    resend,
    dismissNotice,
  }
}
