<script setup lang="ts">
import { computed, inject } from 'vue'
import { useRoute } from 'vue-router'
import { orgKey } from '../state/context.state'
import OrgBoardPanel from './OrgBoardPanel.vue'

const { name } = inject(orgKey)!
const route = useRoute()
const number = computed(() => Number(route.params.number))
</script>

<template>
  <OrgBoardPanel :key="`${name}/${number}`" :org="name" :number="number" />
</template>
