import { ref } from 'vue'
import type { Router } from 'vue-router'

/** The `owner/name` the dashboard confirms as deleted; empty when there is nothing to confirm. */
export const deletedRepo = ref('')

/** Goes to the dashboard with a confirmation that lasts until the next navigation. */
export async function leaveDeletedRepo(router: Router, slug: string) {
  await router.push('/')
  deletedRepo.value = slug
  const stop = router.afterEach(() => {
    deletedRepo.value = ''
    stop()
  })
}
