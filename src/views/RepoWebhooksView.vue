<script setup lang="ts">
import { computed, inject } from 'vue'
import { repoWebhooks } from '../api/webhooks'
import { repoKey } from '../state/context.state'
import WebhooksPanel from './WebhooksPanel.vue'

const { target } = inject(repoKey)!
const api = computed(() => repoWebhooks(target.value))
</script>

<template>
  <WebhooksPanel
    :key="`${target.owner}/${target.name}`"
    :api="api"
    unsupported="Repository webhooks need server 0.4.4 or later. Update the server to use them."
  />
</template>
