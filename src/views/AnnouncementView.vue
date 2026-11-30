<script setup lang="ts">
import { PynAnnouncement, type Announcement } from '@avalon-initiative/pyn-common-ui'
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getAnnouncement } from '../api/announcements'
import { useAction } from '../state/action.state'
import { announcementPageError } from '../state/announcements.state'
import { followClick } from '../state/links.state'
import { previousPath } from '../state/navigation.state'

const route = useRoute()
const router = useRouter()
const announcement = ref<Announcement | null>(null)
const loading = ref(true)
const action = useAction(true, announcementPageError)
const now = new Date()
const backHref = previousPath(router) ?? '/'
const backLabel = backHref === '/' ? 'Dashboard' : 'Back'

const load = async (id: number) => {
  loading.value = true
  announcement.value = null
  await action.attempt(async () => {
    announcement.value = await getAnnouncement(id)
  })
  loading.value = false
}

const back = (e: MouseEvent) => followClick(router, e, backHref)

watch(
  () => Number(route.params.id),
  (id) => {
    if (Number.isSafeInteger(id)) void load(id)
  },
  { immediate: true },
)
</script>

<template>
  <PynAnnouncement
    :announcement="announcement"
    :now="now"
    :loading="loading"
    :error="action.error.value"
    :back-href="backHref"
    :back-label="backLabel"
    @back="back"
  />
</template>
