<script setup lang="ts">
import { isOrgOwner } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { orgWebhooks } from '../api/webhooks'
import { orgKey } from '../state/context.state'
import NotFoundView from './NotFoundView.vue'
import WebhooksPanel from './WebhooksPanel.vue'

const { name, org } = inject(orgKey)!
const api = computed(() => orgWebhooks(name.value))
</script>

<template>
  <WebhooksPanel
    v-if="isOrgOwner(org)"
    :key="name"
    :api="api"
    unsupported="Organization webhooks need a server newer than 0.4.5. Update the server to use them."
  />
  <NotFoundView v-else />
</template>
