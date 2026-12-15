<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynAdminOwners,
  PynViewHeader,
  PynViewStack,
  type AdminOwner,
  type Limits,
  type SetOwnerLimitsRequest,
} from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { ApiError } from '../api/client'
import {
  fetchLimitDefaults,
  freezeOwner,
  lookUpOwner,
  setOwnerLimits,
  unfreezeOwner,
} from '../api/owner-admin'
import { useAction } from '../state/action.state'

const owner = ref<AdminOwner | null>(null)
const defaults = ref<Limits | null>(null)
const query = ref('')
const notFound = ref('')
const action = useAction()

const find = (name: string) =>
  action.attempt(async () => {
    notFound.value = ''
    try {
      owner.value = await lookUpOwner(name)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e
      owner.value = null
      notFound.value = name
    }
  })

// Each change is followed by a fresh read of the owner, so the page shows what the server holds.
const change = (name: string, send: () => Promise<unknown>) =>
  action.attempt(async () => {
    await send()
    owner.value = await lookUpOwner(name)
  })

const setLimits = (name: string, body: SetOwnerLimitsRequest) =>
  change(name, () => setOwnerLimits(name, body))
const freeze = (name: string, reason: string) => change(name, () => freezeOwner(name, reason))
const unfreeze = (name: string) => change(name, () => unfreezeOwner(name))

onMounted(() =>
  action.attempt(async () => {
    defaults.value = await fetchLimitDefaults()
  }),
)
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Owners" />
    <PynAdminOwners
      v-if="defaults"
      v-model:query="query"
      :owner="owner"
      :defaults="defaults"
      :not-found="notFound"
      :busy="action.busy.value"
      :error="action.error.value"
      @search="find"
      @set-limits="setLimits"
      @freeze="freeze"
      @unfreeze="unfreeze"
    />
  </PynViewStack>
</template>
