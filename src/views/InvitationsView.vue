<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynEmptyState,
  PynOrgInvitations,
  PynViewError,
  PynViewHeader,
  PynLoading,
} from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { listMyInvitations } from '../api/orgs'
import { useInvitationAnswers } from '../state/invitation-answers.state'
import { myInvitations } from '../state/invitations.state'
import type { OrgInvitation } from '@avalon-initiative/pyn-common-ui'

const router = useRouter()
const invitations = ref<OrgInvitation[]>([])
const loaded = ref(false)

const load = async () => {
  invitations.value = await listMyInvitations()
  myInvitations.value = invitations.value
}
const { busyOrg, error, attempt, accept, decline } = useInvitationAnswers(load, (path) =>
  router.push(path),
)

onMounted(async () => {
  await attempt(load)
  loaded.value = true
})
</script>

<template>
  <PynViewHeader title="Invitations" />
  <PynViewError v-if="error && !loaded">{{ error }}</PynViewError>
  <PynEmptyState
    v-else-if="loaded && !invitations.length && !error"
    title="No pending invitations"
    description="When an organization invites you, the invitation shows up here."
  />
  <PynLoading v-else-if="!loaded" />
  <PynOrgInvitations
    v-else-if="loaded"
    :invitations="invitations"
    :busy-org="busyOrg"
    :error="error"
    @accept="accept"
    @decline="decline"
  />
</template>
