<script setup lang="ts">
import { PynCommitEmail, PynEmailAddresses, PynViewStack } from '@avalon-initiative/pyn-common-ui'
import type { AccountEmail, CommitEmail, CommitEmailChange } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import {
  addEmail,
  fetchCommitEmail,
  listEmails,
  removeEmail,
  resendEmail,
  setCommitEmail,
  setPrimaryEmail,
} from '../api/emails'
import { useAction } from '../state/action.state'
import { commitEmailError } from '../state/commit-email.state'

const emails = ref<AccountEmail[]>([])
const commitEmail = ref<CommitEmail | null>(null)
const sent = ref('')
const adding = ref(false)
const { busy, error, attempt } = useAction()
const committing = useAction(true, commitEmailError)

// The list still shows when the commit email fails to load; the list section carries that error.
const load = () =>
  attempt(async () => {
    emails.value = await listEmails()
    commitEmail.value = await fetchCommitEmail()
  })

const change = (action: () => Promise<unknown>, linked = '') =>
  attempt(async () => {
    sent.value = ''
    await action()
    emails.value = await listEmails()
    sent.value = linked
  })

const add = (a: string) =>
  change(async () => {
    await addEmail(a)
    adding.value = false
  }, a)

// The server falls back to the private address when the chosen one goes.
const remove = async (a: string) => {
  if (await change(() => removeEmail(a)))
    await committing.attempt(async () => {
      commitEmail.value = await fetchCommitEmail()
    })
}

const pickCommitEmail = (c: CommitEmailChange) =>
  committing.attempt(async () => {
    commitEmail.value = await setCommitEmail(c)
  })

onMounted(load)
</script>

<template>
  <PynViewStack>
    <PynEmailAddresses
      v-model:adding="adding"
      :emails="emails"
      :busy="busy"
      :error="error"
      :sent="sent"
      @add="add"
      @resend="(a: string) => change(() => resendEmail(a), a)"
      @primary="(a: string) => change(() => setPrimaryEmail(a))"
      @remove="remove"
    />
    <PynCommitEmail
      v-if="commitEmail"
      :commit-email="commitEmail"
      :emails="emails"
      :busy="committing.busy.value"
      :error="committing.error.value"
      @change="pickCommitEmail"
    />
  </PynViewStack>
</template>
