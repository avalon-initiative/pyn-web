<script setup lang="ts">
import {
  PynButton,
  PynLoading,
  PynViewError,
  PynViewNotice,
} from '@avalon-initiative/pyn-common-ui'
import { translate as t } from '../state/i18n.state'

defineProps<{ slow?: boolean; unreachable?: boolean }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <template v-if="unreachable">
    <PynViewError>{{ t('app.start.unreachable') }}</PynViewError>
    <PynButton :label="t('app.start.retry')" variant="secondary" @click="$emit('retry')" />
  </template>
  <template v-else>
    <PynViewNotice v-if="slow" tone="warning">{{ t('app.start.slow') }}</PynViewNotice>
    <PynLoading variant="block" :label="t('app.start.loading')" />
  </template>
</template>
