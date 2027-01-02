<script setup lang="ts">
import { PynMyWorkList, PynViewHeader, PynViewSummary } from '@avalon-initiative/pyn-common-ui'
import type { MyIssueItem, MyPullItem } from '@avalon-initiative/pyn-common-ui'
import { computed, onMounted, ref } from 'vue'
import { useT } from '../state/i18n.state'
import {
  myIssuesPage,
  myIssueTotal,
  myPullsPage,
  myPullTotal,
  myTeamIssuesPage,
  myWorkSupported,
} from '../state/my-work.state'
import { usePagedList } from '../state/paged.state'

// The route keys this view by kind, so each page starts its own list.
const props = defineProps<{ kind: 'issues' | 'pulls' }>()

const { t } = useT()
const page = props.kind === 'issues' ? myIssuesPage : myPullsPage
const list = usePagedList<MyIssueItem | MyPullItem>((after) => page({ after }))
const total = computed(() => (props.kind === 'issues' ? myIssueTotal.value : myPullTotal.value))
const title = computed(() => (props.kind === 'issues' ? t('appNav.myIssues') : t('appNav.myPulls')))

const teamTotal = ref(0)
const teamList = usePagedList<MyIssueItem>(async (after) => {
  const found = await myTeamIssuesPage({ after })
  teamTotal.value = found.total
  return found
})

onMounted(() => {
  void list.load()
  if (props.kind === 'issues') void teamList.load()
})
</script>

<template>
  <PynViewSummary v-if="myWorkSupported === false">{{
    t('myWorkView.unsupported')
  }}</PynViewSummary>
  <template v-else>
    <PynViewHeader :title="title" />
    <PynMyWorkList
      :kind="kind"
      :items="list.items.value"
      :total="total ?? 0"
      :has-more="!!list.next.value"
      :busy="list.busy.value"
      :loading="!list.loaded.value && !list.error.value"
      :error="list.error.value || undefined"
      @more="list.more"
      @retry="list.load"
      :team-items="teamList.items.value"
      :team-total="teamTotal"
      :team-has-more="!!teamList.next.value"
      :team-busy="teamList.busy.value"
      :team-error="teamList.error.value || undefined"
      @more-teams="teamList.more"
      @retry-teams="teamList.load"
    />
  </template>
</template>
