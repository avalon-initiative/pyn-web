import { ref, watch } from 'vue'

const KEY = 'pyn.nav-collapsed'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === 'true'
  } catch {
    return false
  }
}

/** Whether the sidebar is collapsed, remembered on this browser. */
export function useNavCollapsed() {
  const collapsed = ref(read())
  watch(
    collapsed,
    (value) => {
      try {
        localStorage.setItem(KEY, String(value))
      } catch {
        // storage unavailable: the choice lasts for this page load
      }
    },
    { flush: 'sync' },
  )
  return collapsed
}
