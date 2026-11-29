<script setup lang="ts">
import {
  PynAdminAnnouncements,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { ApiError } from '../api/client'
import { createAnnouncement, deleteAnnouncement, listAnnouncements } from '../api/announcements'
import { useAction } from '../state/action.state'
import { ANNOUNCEMENT_PAGE, announcementError } from '../state/announcements.state'
import type { Announcement, CreateAnnouncementRequest } from '@avalon-initiative/pyn-common-ui'

const announcements = ref<Announcement[]>([])
const next = ref<number | null>(null)
const adding = ref(false)
const action = useAction(true, announcementError)
const now = new Date()

const drop = (id: number) => {
  announcements.value = announcements.value.filter((a) => a.id !== id)
}

const load = (more = false) =>
  action.attempt(async () => {
    const page = await listAnnouncements(
      ANNOUNCEMENT_PAGE,
      more ? (next.value ?? undefined) : undefined,
    )
    announcements.value = more
      ? [...announcements.value, ...page.announcements]
      : page.announcements
    next.value = page.next_before
  })

const add = async (body: CreateAnnouncementRequest) => {
  const ok = await action.attempt(async () => {
    const made = await createAnnouncement(body)
    announcements.value = [made, ...announcements.value]
  })
  if (ok) adding.value = false
}

// Already gone on the server: take it off the list as well, and still say so.
const remove = (a: Announcement) =>
  action.attempt(async () => {
    try {
      await deleteAnnouncement(a.id)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'announcement_not_found') drop(a.id)
      throw e
    }
    drop(a.id)
  })

onMounted(() => load())
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Announcements" />
    <PynAdminAnnouncements
      v-model:adding="adding"
      :announcements="announcements"
      :busy="action.busy.value"
      :error="action.error.value"
      :has-more="next !== null"
      :now="now"
      @add="add"
      @remove="remove"
      @more="load(true)"
      @cancel="action.error.value = ''"
    />
  </PynViewStack>
</template>
