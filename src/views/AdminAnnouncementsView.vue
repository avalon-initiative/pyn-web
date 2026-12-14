<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynAdminAnnouncements,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { ApiError } from '../api/client'
import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncement,
  listAllAnnouncements,
  updateAnnouncement,
} from '../api/announcements'
import { useAction } from '../state/action.state'
import {
  ANNOUNCEMENT_PAGE,
  announcementError,
  announcementPath,
} from '../state/announcements.state'
import type {
  Announcement,
  CreateAnnouncementRequest,
  UpdateAnnouncementRequest,
} from '@avalon-initiative/pyn-common-ui'

const announcements = ref<Announcement[]>([])
const next = ref<number | null>(null)
const adding = ref(false)
const editing = ref<Announcement | null>(null)
const action = useAction(true, announcementError)
const now = new Date()

const drop = (id: number) => {
  announcements.value = announcements.value.filter((a) => a.id !== id)
}

const fetchPage = async (more: boolean) => {
  const page = await listAllAnnouncements(
    ANNOUNCEMENT_PAGE,
    more ? (next.value ?? undefined) : undefined,
  )
  announcements.value = more ? [...announcements.value, ...page.announcements] : page.announcements
  next.value = page.next_before
}

const load = (more = false) => action.attempt(() => fetchPage(more))

const add = async (body: CreateAnnouncementRequest) => {
  const ok = await action.attempt(async () => {
    const made = await createAnnouncement(body)
    announcements.value = [made, ...announcements.value]
  })
  if (ok) adding.value = false
}

// List items carry no body, so the form gets the announcement read by id.
const edit = (a: Announcement) =>
  action.attempt(async () => {
    editing.value = await getAnnouncement(a.id)
  })

const update = async (a: Announcement, changes: UpdateAnnouncementRequest) => {
  const ok = await action.attempt(async () => {
    await updateAnnouncement(a.id, changes)
  })
  if (!ok) return
  editing.value = null
  await load()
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
      v-model:editing="editing"
      :announcements="announcements"
      :busy="action.busy.value"
      :error="action.error.value"
      :has-more="next !== null"
      :now="now"
      :announcement-href="announcementPath"
      @add="add"
      @edit="edit"
      @update="update"
      @remove="remove"
      @more="load(true)"
      @cancel="action.error.value = ''"
    />
  </PynViewStack>
</template>
