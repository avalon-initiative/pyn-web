<script setup lang="ts">
import { PynLabelList, PynViewHeader, PynViewSummary } from '@avalon-initiative/pyn-common-ui'
import type { IssueLabel, NewLabel } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { createLabel, deleteLabel, listLabels, updateLabel } from '../api/issues'
import { ApiError } from '../api/client'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { canWrite } from '../state/freeze.state'
import { useT } from '../state/i18n.state'
import { labelBody, toLabel } from '../state/issue.state'
import { EDIT_POLICY } from '../state/policy.state'

const { t } = useT()
const { target, permissions, frozen, issuesSupported } = inject(repoKey)!
const canEdit = computed(() => canWrite(permissions.value.includes(EDIT_POLICY), frozen.value))
const labels = ref<IssueLabel[]>([])
const loading = ref(true)
const editing = ref<number | 'new' | null>(null)
const load = useAction()
const save = useAction()
const remove = useAction()
const exists = ref(false)

async function read() {
  const t = target.value
  const found = await listLabels(t)
  if (t === target.value) labels.value = found.map(toLabel)
}

// `label_exists` belongs under the name field.
const write = (request: () => Promise<unknown>) => {
  exists.value = false
  return save.attempt(async () => {
    try {
      await request()
    } catch (e) {
      exists.value = e instanceof ApiError && e.code === 'label_exists'
      throw e
    }
    await read()
  })
}
const create = (l: NewLabel) => write(() => createLabel(target.value, labelBody(l)))
const update = (l: NewLabel & { id: number }) =>
  write(() => updateLabel(target.value, l.id, labelBody(l)))
const onDelete = (id: number) =>
  remove.attempt(async () => {
    await deleteLabel(target.value, id)
    await read()
  })

watch(editing, () => {
  save.error.value = ''
  exists.value = false
})
watch(
  target,
  async () => {
    labels.value = []
    editing.value = null
    loading.value = true
    await load.attempt(read)
    loading.value = false
  },
  { immediate: true },
)
</script>

<template>
  <PynViewSummary v-if="issuesSupported === false">{{
    t('issueViews.unsupported')
  }}</PynViewSummary>
  <template v-else>
    <PynViewHeader :title="t('issueViews.labelsTab')" />
    <PynLabelList
      v-model:editing="editing"
      :labels="labels"
      :can-edit="canEdit"
      :loading="loading"
      :error="load.error.value || undefined"
      :busy="save.busy.value || remove.busy.value"
      :save-error="exists ? undefined : save.error.value || undefined"
      :name-error="exists ? save.error.value || undefined : undefined"
      :delete-error="remove.error.value || undefined"
      @create="create"
      @update="update"
      @delete="onDelete"
    />
  </template>
</template>
