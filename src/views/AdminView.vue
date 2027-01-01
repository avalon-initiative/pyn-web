<script setup lang="ts">
import { PynAdminLayout, PynUpdateNotice } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { useRoute } from 'vue-router'
import { fetchUpdateStatus } from '../api/admin'
import { useUpdateNotice } from '../state/update-notice.state'
import NotFoundView from './NotFoundView.vue'
import { sessionKey } from '../state/context.state'
import { adminSections } from '../state/nav.state'

const { admin } = inject(sessionKey)!
const route = useRoute()
const { notice, dismiss } = useUpdateNotice(() =>
  admin.value ? fetchUpdateStatus() : Promise.reject(),
)
const items = adminSections()
const current = computed(() => String(route.name ?? '').replace(/^admin-/, ''))
</script>

<template>
  <NotFoundView v-if="!admin" />
  <PynAdminLayout v-else :items="items" :current="current" hide-nav>
    <PynUpdateNotice v-if="notice" v-bind="notice" @dismiss="dismiss" />
    <RouterView />
  </PynAdminLayout>
</template>
