<script setup lang="ts">
import { PynOrgSettingsLayout } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { useRoute } from 'vue-router'
import NotFoundView from './NotFoundView.vue'
import { orgKey } from '../state/context.state'
import { orgSettingsSections } from '../state/nav.state'

const { name, org } = inject(orgKey)!
const route = useRoute()
const sections = computed(() => orgSettingsSections(name.value, org.value?.role))
const current = computed(() => route.path.split('/')[4] || 'settings')
</script>

<template>
  <PynOrgSettingsLayout v-if="sections.length" :sections="sections" :current="current" hide-nav>
    <RouterView />
  </PynOrgSettingsLayout>
  <NotFoundView v-else />
</template>
