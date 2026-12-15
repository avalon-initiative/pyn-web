import { onBeforeUnmount, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

/** Asks before a page with a half-filled form is left, by link, back button, reload or close. */
export function useLeaveGuard(message: string) {
  const dirty = ref(false)
  const warn = (e: BeforeUnloadEvent) => dirty.value && e.preventDefault()
  window.addEventListener('beforeunload', warn)
  onBeforeUnmount(() => window.removeEventListener('beforeunload', warn))
  onBeforeRouteLeave(() => !dirty.value || window.confirm(message))
  return {
    dirty,
    mark: (value: boolean) => (dirty.value = value),
    settle: () => (dirty.value = false),
  }
}
