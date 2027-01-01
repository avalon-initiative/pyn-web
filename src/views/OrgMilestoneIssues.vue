<script setup lang="ts">
import { PynMyWorkList, PynViewSummary } from '@avalon-initiative/pyn-common-ui'
import type { MyIssueItem } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { listOrgMilestoneIssues } from '../api/milestones'
import { useT } from '../state/i18n.state'
import { toIssueSummary } from '../state/issue.state'
import { usePagedList } from '../state/paged.state'

// Keyed by organization and number, so each milestone starts its own list.
const props = defineProps<{ org: string; number: number }>()

const { t } = useT()
const total = ref(0)
const list = usePagedList<MyIssueItem>(async (after) => {
  const page = await listOrgMilestoneIssues(props.org, props.number, after)
  total.value = page.total
  const items = page.issues.map((i) => ({
    owner: i.owner,
    name: i.name,
    issue: { ...toIssueSummary(i.issue, i), milestone: null },
  }))
  return { items, next: page.next_after }
})

onMounted(list.load)
</script>

<template>
  <PynViewSummary v-if="list.loaded.value && !list.error.value && !list.items.value.length">{{
    t('milestoneViews.noIssues')
  }}</PynViewSummary>
  <PynMyWorkList
    v-else
    kind="issues"
    :aria-label="t('milestoneViews.issues')"
    :items="list.items.value"
    :total="total"
    :has-more="!!list.next.value"
    :busy="list.busy.value"
    :loading="!list.loaded.value && !list.error.value"
    :error="list.error.value || undefined"
    @more="list.more"
    @retry="list.load"
  />
</template>
