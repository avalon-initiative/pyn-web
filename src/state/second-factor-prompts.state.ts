import { onUnmounted, ref, watch } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import type { SecondFactorForm, SecondFactorMethod } from '@avalon-initiative/pyn-common-ui'
import type * as twoFactorApi from '../api/two-factor'
import { freshPrompt } from './fresh.state'
import type { SignInFormState } from './sign-in-form.state'
import { SECURITY_PATH, onEnrolmentRequired, twoFactorDue } from './two-factor.state'
import { getPasskey, passkeysSupported } from './webauthn.state'

export type SecondFactorApi = Pick<
  typeof twoFactorApi,
  'beginPasskeyVerify' | 'fetchTwoFactor' | 'finishPasskeyVerify' | 'verifySecondFactor'
>

/** What a signed-in page is asked for: a fresh second factor, or enrolling one. */
export function useSecondFactorPrompts(opts: {
  api: SecondFactorApi
  route: RouteLocationNormalizedLoaded
  router: Router
  form: SignInFormState
}) {
  const { api, route, router, form } = opts
  const { attempt, ceremony, error } = form
  const freshPasskeys = ref(false)
  const freshMethods = ref<SecondFactorMethod[]>()

  const submitFresh = (second: SecondFactorForm) =>
    attempt(async () => {
      await api.verifySecondFactor(second.code.trim())
      freshPrompt.value?.settle(true)
    })

  const freshWithPasskey = () =>
    attempt(() =>
      ceremony(async () => {
        const begun = await api.beginPasskeyVerify()
        await api.finishPasskeyVerify(begun.ceremony, await getPasskey(begun.public_key))
        freshPrompt.value?.settle(true)
      }),
    )

  const cancelFresh = () => {
    error.value = ''
    freshPrompt.value?.settle(false)
  }

  watch(freshPrompt, async (prompt) => {
    error.value = ''
    freshPasskeys.value = false
    freshMethods.value = undefined
    if (!prompt) return
    const status = await api.fetchTwoFactor().catch(() => null)
    freshPasskeys.value =
      !!status?.passkeys_available && (status.passkeys?.length ?? 0) > 0 && passkeysSupported()
    if (status)
      freshMethods.value = [
        ...(status.factors.length ? (['totp'] as const) : []),
        ...(freshPasskeys.value ? (['passkey'] as const) : []),
        ...(status.recovery_codes_left > 0 ? (['recovery'] as const) : []),
      ]
  })

  onEnrolmentRequired(async () => {
    if (!twoFactorDue.value)
      twoFactorDue.value = (await api.fetchTwoFactor().catch(() => null))?.required ?? null
    if (route.path !== SECURITY_PATH) await router.push(SECURITY_PATH)
  })
  onUnmounted(() => onEnrolmentRequired(null))

  return { freshMethods, freshPasskeys, submitFresh, freshWithPasskey, cancelFresh }
}
