<script setup lang="ts">
import { PynIdentities } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { listIdentities, startLink, unlinkIdentity } from '../api/identities'
import { fetchSignInOptions } from '../api/auth'
import { useAction } from '../state/action.state'
import { linkCheckError } from '../state/identity-link.state'
import type { ExternalIdentity, ExternalProvider } from '@avalon-initiative/pyn-common-ui'

const identities = ref<ExternalIdentity[]>([])
const provider = ref<ExternalProvider | null>(null)
const loaded = ref(false)
const { busy, error, attempt } = useAction()
const route = useRoute()

const load = async () => {
  await attempt(async () => {
    provider.value = (await fetchSignInOptions()).external ?? null
    identities.value = await listIdentities()
  })
  loaded.value = true
  error.value ||= linkCheckError(route?.query.error)
}

const link = () =>
  attempt(async () => {
    window.location.assign(await startLink('/_/settings/identities'))
  })

const unlink = (id: string) =>
  attempt(async () => {
    await unlinkIdentity(id)
    identities.value = await listIdentities()
  })

onMounted(load)
</script>

<template>
  <PynIdentities
    v-if="loaded"
    :identities="identities"
    :provider="provider"
    :busy="busy"
    :error="error"
    @link="link"
    @unlink="unlink"
  />
</template>
