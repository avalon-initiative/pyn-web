import { onBeforeUnmount, shallowRef, watchEffect } from 'vue'
import type { ShallowRef } from 'vue'
import type { OrgNav, RepoNav } from '../types/nav.types'

// What the open views found out about the page's owner, for the sidebar outside them.
export const repoNav = shallowRef<RepoNav | null>(null)
export const orgNav = shallowRef<OrgNav | null>(null)

/** Publishes `value` into `into` for as long as the view is on the page. */
export function publishNav<T>(into: ShallowRef<T | null>, value: () => T | null) {
  watchEffect(() => (into.value = value()))
  onBeforeUnmount(() => (into.value = null))
}
