<script setup lang="ts">
import { PynMyWorkList } from '@avalon-initiative/pyn-common-ui'
import type { IssueState, MyIssueItem } from '@avalon-initiative/pyn-common-ui'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listOrgMilestoneIssues } from '../api/milestones'
import { useT } from '../state/i18n.state'
import { toIssueSummary } from '../state/issue.state'
import { reloadOn, usePagedList } from '../state/paged.state'

// Keyed by organization and number, so each milestone starts its own list.
const props = defineProps<{ org: string; number: number }>()

const { t } = useT()
const route = useRoute()
const router = useRouter()
const status = computed<IssueState>(() => (route.query.state === 'closed' ? 'closed' : 'open'))
const totals = ref({ open: 0, closed: 0 })

async function read(state: IssueState, after?: string, limit?: number) {
  const page = await listOrgMilestoneIssues(props.org, props.number, state, after, limit)
  totals.value[state] = page.total
  const items = page.issues.map((i) => ({
    owner: i.owner,
    name: i.name,
    issue: { ...toIssueSummary(i.issue, i), milestone: null },
  }))
  return { items, next: page.next_after }
}
const list = usePagedList<MyIssueItem, string>((after) => read(status.value, after))

// The count of the tab that is not shown.
async function readOther() {
  try {
    await read(status.value === 'open' ? 'closed' : 'open', undefined, 1)
  } catch {
    // Its count stays as it was.
  }
}

const setStatus = (s: IssueState) =>
  router.replace({ query: { ...route.query, state: s === 'open' ? undefined : s } })

reloadOn(list, [status])
void readOther()
</script>

<template>
  <PynMyWorkList
    kind="issues"
    :label="t('milestoneViews.issues')"
    :items="list.items.value"
    :total="totals[status]"
    :status="status"
    :counts="totals"
    :empty-description="
      status === 'open' ? t('milestoneViews.noOpenIssues') : t('milestoneViews.noClosedIssues')
    "
    :has-more="!!list.next.value"
    :busy="list.busy.value"
    :loading="!list.loaded.value && !list.error.value"
    :error="list.error.value || undefined"
    @update:status="setStatus"
    @more="list.more"
    @retry="list.load"
  />
</template>
