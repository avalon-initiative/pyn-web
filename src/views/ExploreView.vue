<script setup lang="ts">
import {
  PynButton,
  PynRepoList,
  PynSignInPrompt,
  PynViewHeader,
  PynViewNotice,
} from '@avalon-initiative/pyn-common-ui'
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useExplore } from '../state/explore.state'
import { repoRows } from '../state/repo.state'
import { signInHref } from '../state/sign-in.state'
import { useT } from '../state/i18n.state'

const { t } = useT()
const route = useRoute()
const { repos, next, loaded, busy, error, refused, load, more } = useExplore()

const rows = computed(() => repoRows(repos.value))

onMounted(load)
</script>

<template>
  <PynViewHeader :title="t('exploreView.title')" />
  <PynSignInPrompt
    v-if="refused"
    :message="t('exploreView.signIn')"
    :sign-in-href="signInHref(route.fullPath)"
  />
  <PynViewNotice v-else-if="error" tone="warning">{{ error }}</PynViewNotice>
  <template v-else-if="loaded">
    <PynRepoList :repos="rows" :empty="t('exploreView.empty')" />
    <PynButton
      v-if="next"
      :label="t('exploreView.more')"
      variant="secondary"
      :disabled="busy"
      @click="more"
    />
  </template>
</template>
