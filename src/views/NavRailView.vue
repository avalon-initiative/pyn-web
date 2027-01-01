<script setup lang="ts">
import { PynGlobalRail } from '@avalon-initiative/pyn-common-ui'
import type { AppNav } from '../types/nav.types'

defineProps<{ nav: AppNav; collapsed: boolean }>()
const emit = defineEmits<{ expand: [] }>()
</script>

<template>
  <PynGlobalRail
    :items="nav.global"
    :current="nav.railCurrent"
    :collapsed="collapsed"
    :sections="nav.sidebar?.groups.filter((g) => !g.searchable)"
    :section-current="nav.sidebar?.current"
    :sections-label="nav.sidebar?.title"
    :back="nav.sidebar?.back"
    @expand="emit('expand')"
  />
</template>
