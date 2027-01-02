<script setup lang="ts">
import { PynCommentOrder, PynProfileForm, PynViewStack } from '@avalon-initiative/pyn-common-ui'
import type { CommentOrder, ProfileValues } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref, watch } from 'vue'
import { fetchMe } from '../api/admin'
import { updatePreferences } from '../api/preferences'
import { removeAvatar, saveProfile, uploadAvatar } from '../api/profile'
import type { Profile } from '../api/profile'
import { useAction } from '../state/action.state'
import { ownProfile } from '../state/own-profile.state'
import ContactSettingsPanel from './ContactSettingsPanel.vue'
import { applyPreferences, ensurePreferences, preferences } from '../state/preferences.state'
import { sessionKey } from '../state/context.state'

const session = inject(sessionKey)!
const profile = ref<Profile>({})
const form = computed(() => ({ ...profile.value, visibility: undefined }))
// An unset visibility means everything shows; passing it keeps the Visibility section on the form.
const visibility = computed(() => profile.value.visibility ?? {})
const keep = (next: Profile) => (ownProfile.value = profile.value = next)
const success = ref('')
const avatarError = ref('')
const { busy, error, attempt } = useAction()
const avatar = useAction()
const ordering = useAction()

watch(session.user, (name) => void ensurePreferences(name), { immediate: true })

onMounted(async () => {
  profile.value = (await fetchMe().catch(() => null))?.profile ?? {}
})

const setCommentOrder = (comment_order: CommentOrder) =>
  ordering.attempt(async () => {
    applyPreferences(await updatePreferences({ comment_order }))
  })

const save = (values: ProfileValues) =>
  attempt(async () => {
    success.value = ''
    keep(await saveProfile(values))
    success.value = 'Profile saved.'
  })

async function changeAvatar(change: () => Promise<Profile>) {
  avatarError.value = ''
  const ok = await avatar.attempt(async () => {
    keep(await change())
  })
  if (!ok) avatarError.value = avatar.error.value
}
</script>

<template>
  <PynViewStack>
    <PynProfileForm
      :profile="form"
      :visibility="visibility"
      :user="session.user.value"
      :avatar-url="profile.avatar_url ?? undefined"
      :busy="busy"
      :avatar-busy="avatar.busy.value"
      :error="error"
      :avatar-error="avatarError"
      :success="success"
      @save="save"
      @avatar="(file: File) => changeAvatar(() => uploadAvatar(file))"
      @remove-avatar="changeAvatar(removeAvatar)"
    />
    <ContactSettingsPanel />
    <PynCommentOrder
      v-if="preferences"
      :order="preferences.comment_order"
      :busy="ordering.busy.value"
      :error="ordering.error.value || undefined"
      @change="setCommentOrder"
    />
  </PynViewStack>
</template>
