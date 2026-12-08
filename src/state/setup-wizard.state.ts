import { ref } from 'vue'
import type { Router } from 'vue-router'
import type { SetupForm, SetupStatus } from '@avalon-initiative/pyn-common-ui'
import type * as authApi from '../api/auth'
import { canonicalName } from './name.state'
import type { SignInFormState } from './sign-in-form.state'

/** First-run setup of an uninitialised server. */
export function useSetupWizard(opts: {
  api: Pick<typeof authApi, 'completeSetup'>
  router: Router
  form: SignInFormState
  loadOptions: () => Promise<void>
}) {
  const { api, router, form } = opts
  const setup = ref<SetupStatus | null>(null)
  const setupDone = ref(false)

  const finishSetup = (details: SetupForm) =>
    form.attempt(async () => {
      if (form.refuseName(details.username)) return
      form.typedName.value = canonicalName(details.username)
      const username = form.typedName.value
      await api.completeSetup({ ...details, username })
      form.setupUsername.value = username
      setupDone.value = true
    })

  // Setup creates no session: leaving the wizard lands on the normal sign-in page, at `to` once signed in.
  const leaveSetup = async (to?: string) => {
    setup.value = null
    setupDone.value = false
    await opts.loadOptions()
    if (to) await router.push(to)
  }

  return { setup, setupDone, finishSetup, leaveSetup }
}
