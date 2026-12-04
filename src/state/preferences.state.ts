import { computed, ref } from 'vue'
import type { CommentOrder } from '@avalon-initiative/pyn-common-ui'
import { isActing } from './acting.state'
import { fetchPreferences, type Preferences } from '../api/preferences'

/** The signed-in account's preferences; null until loaded or when the server lacks them. */
export const preferences = ref<Preferences | null>(null)

let owner = ''
let loading: Promise<void> | null = null
let generation = 0

/** Reads `user`'s preferences once per sign-in; a failure leaves them null and is retried on the next call. */
export function ensurePreferences(user: string): Promise<void> {
  if (user !== owner) resetPreferences()
  owner = user
  if (preferences.value || isActing()) return Promise.resolve()
  if (loading) return loading
  const mine = generation
  loading = fetchPreferences()
    .then((p) => {
      if (mine === generation) preferences.value = p
    })
    .catch(() => undefined)
    .finally(() => {
      if (mine === generation) loading = null
    })
  return loading
}

export function applyPreferences(p: Preferences) {
  preferences.value = p
}

export function resetPreferences() {
  owner = ''
  generation++
  loading = null
  preferences.value = null
}

export const commentOrder = computed<CommentOrder>(
  () => preferences.value?.comment_order ?? 'oldest_first',
)
