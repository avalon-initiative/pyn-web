<script setup lang="ts">
import {
  PynIssueTimeline,
  PynLoading,
  PynMarkdown,
  PynViewAction,
  PynViewError,
  PynViewStack,
  repoPath,
} from '@avalon-initiative/pyn-common-ui'
import type { IssueTimelineEntry } from '@avalon-initiative/pyn-common-ui'
import { ref } from 'vue'
import * as api from '../api/issues'
import { useAction } from '../state/action.state'
import { useT } from '../state/i18n.state'
import { allPages, toLabel, toTimeline } from '../state/issue.state'

// Mounted anew for each issue.
const props = defineProps<{ owner: string; name: string; number: number }>()

const { t } = useT()
const page = useAction()
const body = ref<string>()
const entries = ref<IssueTimelineEntry[]>([])

void page.attempt(async () => {
  const r = { owner: props.owner, name: props.name }
  const [issue, comments, events, labels] = await Promise.all([
    api.getIssue(r, props.number),
    allPages(async (after) => {
      const p = await api.listIssueComments(r, props.number, after)
      return { items: p.comments, next: p.next_after }
    }),
    allPages(async (after) => {
      const p = await api.listIssueEvents(r, props.number, after)
      return { items: p.events, next: p.next_after }
    }),
    api.listLabels(r),
  ])
  body.value = issue.body
  entries.value = toTimeline(comments, events, labels.map(toLabel))
})
</script>

<template>
  <PynViewError v-if="page.error.value">{{ page.error.value }}</PynViewError>
  <PynLoading v-else-if="body === undefined" />
  <PynViewStack v-else>
    <PynViewAction :href="repoPath({ owner, name }, `issues/${number}`)">
      {{ t('boardPage.panel.open') }}
    </PynViewAction>
    <PynMarkdown :source="body" :owner="owner" :name="name" />
    <PynIssueTimeline :entries="entries" :owner="owner" :name="name" />
  </PynViewStack>
</template>
