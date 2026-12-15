<script setup lang="ts">
import {
  ownerChoices,
  PynTokenForm,
  PynViewAction,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import type { OrgInfo, RepoOption, TokenForm } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { listMyOrgs } from '../api/orgs'
import { listRepos } from '../api/repos'
import { createToken } from '../api/tokens'
import { useAction } from '../state/action.state'
import { sessionKey } from '../state/context.state'
import { useT } from '../state/i18n.state'
import { useLeaveGuard } from '../state/leave-guard.state'
import { newTokenSecret } from '../state/new-secret.state'
import { useRepoChoices } from '../state/repo-choices.state'

const TOKENS = '/_/settings/tokens'
const { t } = useT()
const router = useRouter()
const user = inject(sessionKey)!.user
const orgs = ref<OrgInfo[]>([])
const { busy, error, attempt } = useAction()
const { touch, settle } = useLeaveGuard(t('tokenPages.leave'))

// Cancel is a deliberate leave; the capture-phase click has already marked the form dirty.
const leave = () => {
  settle()
  return router.push(TOKENS)
}

const owners = computed(() =>
  ownerChoices(user.value, orgs.value).map((name) => ({
    name,
    kind: name === user.value ? ('account' as const) : ('org' as const),
  })),
)

const owner = ref(user.value)
const repos = useRepoChoices(
  (after) => listRepos(owner.value, { after }),
  (r): RepoOption => ({ name: `${r.owner}/${r.name}`, visibility: r.visibility }),
  attempt,
)

const changeOwner = (name: string) => {
  owner.value = name
  return repos.reset()
}

const create = (form: TokenForm) =>
  attempt(async () => {
    newTokenSecret.value = (await createToken(form)).token
    settle()
    await router.push(TOKENS)
  })

onMounted(async () => {
  orgs.value = await listMyOrgs().catch(() => [])
  await repos.reset()
})
</script>

<template>
  <PynViewStack>
    <PynViewHeader :title="t('tokenPages.newToken')">
      <PynViewAction :href="TOKENS">{{ t('tokenPages.backTokens') }}</PynViewAction>
    </PynViewHeader>
    <div role="presentation" @input="touch" @change="touch" @click.capture="touch">
      <PynTokenForm
        :owners="owners"
        :repos="repos.items.value"
        :has-more-repos="repos.hasMore.value"
        :loading-repos="repos.loading.value"
        :busy="busy"
        :error="error"
        @submit="create"
        @cancel="leave"
        @owner-change="changeOwner"
        @more-repos="repos.more"
      />
    </div>
  </PynViewStack>
</template>
