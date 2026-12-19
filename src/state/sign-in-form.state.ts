import { ref } from 'vue'
import type { BlockedStatus, SignInForm } from '@avalon-initiative/pyn-common-ui'
import { blockedStatus } from './account.state'
import { describeNameError, nameProblem, useNameCheck } from './name.state'
import { passkeyBrowserError } from './webauthn.state'

/** The state the shell's forms share: setup, sign-in, the second-factor prompts and account restore. */
export function useSignInForm() {
  const busy = ref(false)
  const error = ref('')
  const notice = ref<{ status: BlockedStatus; user?: string } | null>(null)
  const typedName = ref('')
  const pendingUser = ref('')
  const challenge = ref<SignInForm | null>(null)
  const setupUsername = ref('')

  async function attempt(
    action: () => Promise<void>,
    describe: (e: unknown, name: string) => string = describeNameError,
  ) {
    busy.value = true
    error.value = ''
    try {
      await action()
    } catch (e) {
      const status = blockedStatus(e)
      if (status) notice.value = { status, user: pendingUser.value }
      else error.value = describe(e, typedName.value)
    } finally {
      busy.value = false
    }
  }

  /** Shows the format problem and returns true when the name cannot be valid. */
  function refuseName(name: string): boolean {
    error.value = nameProblem(name)
    return error.value !== ''
  }

  /** Runs a passkey ceremony, turning a dismissed browser prompt into the error text. */
  async function ceremony(run: () => Promise<void>) {
    try {
      await run()
    } catch (e) {
      const text = passkeyBrowserError(e)
      if (!text) throw e
      error.value = text
    }
  }

  return {
    ...useNameCheck(),
    busy,
    error,
    notice,
    typedName,
    pendingUser,
    challenge,
    setupUsername,
    attempt,
    refuseName,
    ceremony,
  }
}

export type SignInFormState = ReturnType<typeof useSignInForm>
