<script setup lang="ts">
import { adminWebhooks } from '../api/webhooks'
import WebhooksPanel from './WebhooksPanel.vue'
</script>

<template>
  <WebhooksPanel :api="adminWebhooks" />
</template>
