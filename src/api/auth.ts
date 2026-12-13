import { setCsrfToken } from '../state/csrf.state'
import type {
  RegisterForm,
  SetupForm,
  SetupStatus,
  SignInForm,
} from '@avalon-initiative/pyn-common-ui'
import type { Registered, RegistrationInfo, Session, SignInOptions } from '../types/auth.types'
import type { PasskeyRequest } from '../types/two-factor.types'
import { ApiError } from './client'
import { api, call } from './http'
import type { Schemas } from './schema'

export const fetchRegistration = () => call<RegistrationInfo>(api.GET('/v1/registration'))

/** The server sets the HttpOnly session cookie; the page only keeps the CSRF token. */
export async function signIn(form: SignInForm, code?: string): Promise<Session> {
  const session = await call<Session>(
    api.POST('/v1/session', {
      body: {
        username: form.username,
        password: form.password,
        code: code ?? null,
        remember: !!form.staySignedIn,
      },
    }),
  )
  setCsrfToken(session.csrf_token)
  return session
}

export const beginPasskeySignIn = (username?: string) =>
  call<PasskeyRequest>(
    api.POST('/v1/session/passkey/begin', { body: { username: username || null } }),
  )

export async function finishPasskeySignIn(
  ceremony: string,
  credential: Schemas['PasskeyAssertionCredential'],
  staySignedIn = false,
): Promise<Session> {
  const session = await call<Session>(
    api.POST('/v1/session/passkey/finish', {
      body: { ceremony, credential, remember: staySignedIn },
    }),
  )
  setCsrfToken(session.csrf_token)
  return session
}

/** The session the browser's cookie already holds, or null when signed out. */
export async function restoreSession(): Promise<Session | null> {
  try {
    const session = await call<Session | null>(
      api.GET('/v1/session', { params: { query: { optional: true } } }),
    )
    if (!session) return null
    setCsrfToken(session.csrf_token)
    return session
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}

export const register = (form: RegisterForm) =>
  call<Registered>(
    api.POST('/v1/register', {
      body: { ...form, email: form.email || null, invite: form.invite || null },
    }),
  )

export const verifyEmail = (token: string) =>
  call<Registered>(api.POST('/v1/register/verify', { body: { token } }))

export const resendVerification = (email: string) =>
  call<void>(api.POST('/v1/register/resend', { body: { email } }))

/** Ends the session on the server. A failure keeps the token, as the session may still be live. */
export async function signOut(): Promise<void> {
  await call<void>(api.DELETE('/v1/session'))
  setCsrfToken('')
}

export const fetchSetupStatus = () =>
  call<SetupStatus & Pick<Schemas['SetupStatus'], 'access_mode'>>(api.GET('/v1/setup'))

export const completeSetup = (form: SetupForm) =>
  call<{ user: string }>(
    api.POST('/v1/setup', {
      body: {
        token: form.token.trim(),
        username: form.username,
        password: form.password,
        email: form.email || null,
        server_name: form.server_name || null,
        public_url: form.public_url || null,
        registration: form.registration,
      },
    }),
  )

export const fetchSignInOptions = () => call<SignInOptions>(api.GET('/v1/sign-in-options'))
