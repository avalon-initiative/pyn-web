import { onBeforeUnmount, onMounted } from 'vue'
import { appIsReloading } from './sign-out.state'

/** Asks the browser to confirm a reload, a closed tab or a link to another site while `unsent()` holds. */
export function useUnloadGuard(unsent: () => boolean) {
  const warn = (e: BeforeUnloadEvent) => {
    if (appIsReloading() || !unsent()) return
    e.preventDefault()
  }
  onMounted(() => window.addEventListener('beforeunload', warn))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
}
