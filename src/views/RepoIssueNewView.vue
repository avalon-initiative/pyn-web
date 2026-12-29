<script setup lang="ts">
import { PynIssueForm, PynViewSummary, repoPath } from '@avalon-initiative/pyn-common-ui'
import type { NewIssue } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { createIssue } from '../api/issues'
import { useAction } from '../state/action.state'
import { repoKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { useLeaveGuard } from '../state/leave-guard.state'

const { t } = useT()
const { target, issuesSupported, reloadIssues } = inject(repoKey)!
const router = useRouter()
const create = useAction()
const title = ref('')
const body = ref('')
const listHref = computed(() => repoPath(target.value, 'issues'))

const guard = useLeaveGuard(t('issueViews.discard'))
watch([title, body], ([a, b]) => guard.mark(!!(a.trim() || b.trim())))

function submit(issue: NewIssue) {
  const to = target.value
  return create.attempt(async () => {
    const made = await createIssue(to, { title: issue.title, body: issue.body, type: issue.type })
    guard.settle()
    void reloadIssues?.()
    await router.push(repoPath(to, `issues/${made.number}`))
  })
}
</script>

<template>
  <PynViewSummary v-if="issuesSupported === false">{{
    t('issueViews.unsupported')
  }}</PynViewSummary>
  <PynIssueForm
    v-else
    v-model:title="title"
    v-model:body="body"
    :busy="create.busy.value"
    :error="create.error.value || undefined"
    :cancel-href="listHref"
    @submit="submit"
  />
</template>
