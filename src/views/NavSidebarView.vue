<script setup lang="ts">
import { PynContextSidebar } from '@avalon-initiative/pyn-common-ui'
import { onMounted } from 'vue'
import type { AppNav } from '../types/nav.types'

defineProps<{ sidebar: AppNav; drawer: boolean; collapsed: boolean }>()
const emit = defineEmits<{
  collapse: []
  expand: []
  search: [group: string, query: string]
}>()
// A new sidebar has an empty search box, so the filter starts empty too.
onMounted(() => emit('search', '', ''))
</script>

<template>
  <PynContextSidebar
    :title="sidebar.title"
    :subtitle="sidebar.subtitle"
    :avatar-url="sidebar.avatarUrl"
    :groups="sidebar.groups"
    :pinned="sidebar.pinned"
    :current="sidebar.current"
    :back="sidebar.back"
    :collapsible="!drawer"
    :collapsed="collapsed"
    :inline="drawer"
    @collapse="emit('collapse')"
    @expand="emit('expand')"
    @search="(group, query) => emit('search', group, query)"
  />
</template>
