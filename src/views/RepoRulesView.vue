<script setup lang="ts">
import { PynLoading, PynReviewRuleSettings, PynViewError } from '@avalon-initiative/pyn-common-ui'
import type { PullReviewRule } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { getReviewRule, setReviewRule } from '../api/pulls'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'

const { target, permissions, frozen } = inject(repoKey)!
const rule = ref<PullReviewRule | null>(null)
const load = useAction()
const save = useAction()
const canEdit = computed(() => canWrite(permissions.value.includes('manage_roles'), frozen.value))

watch(
  target,
  (t) => {
    rule.value = null
    void load.attempt(async () => {
      const got = await getReviewRule(t)
      if (t === target.value) rule.value = got
    })
  },
  { immediate: true },
)

const onSave = (next: PullReviewRule) =>
  save.attempt(async () => {
    rule.value = await setReviewRule(target.value, next)
  })
</script>

<template>
  <PynReviewRuleSettings
    v-if="rule"
    :rule="rule"
    :readonly="!canEdit"
    :busy="save.busy.value"
    :error="save.error.value || undefined"
    @save="onSave"
  />
  <PynViewError v-else-if="load.error.value">{{ load.error.value }}</PynViewError>
  <PynLoading v-else />
</template>
