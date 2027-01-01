<script setup lang="ts">
import { PynContextSidebar } from '@avalon-initiative/pyn-common-ui'
import { onMounted } from 'vue'
import type { AppNav } from '../types/nav.types'

defineProps<{ sidebar: NonNullable<AppNav['sidebar']>; drawer: boolean }>()
const emit = defineEmits<{ collapse: []; search: [group: string, query: string] }>()
// A new sidebar has an empty search box, so the filter starts empty too.
onMounted(() => emit('search', '', ''))
</script>

<template>
  <PynContextSidebar
    :title="sidebar.title"
    :subtitle="sidebar.subtitle"
    :avatar-url="sidebar.avatarUrl"
    :groups="sidebar.groups"
    :current="sidebar.current"
    :back="sidebar.back"
    :collapsible="!drawer"
    :inline="drawer"
    @collapse="emit('collapse')"
    @search="(group, query) => emit('search', group, query)"
  />
</template>
