<script setup lang="ts">
import {
  PynAccessMode,
  PynEmailStatus,
  PynViewError,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import { computed, onMounted, ref } from 'vue'
import { fetchAccessMode, fetchAdminSettings, sendTestEmail, setAccessMode } from '../api/admin'
import { fetchRegistration } from '../api/auth'
import { useAction } from '../state/action.state'
import { accessChecklist } from '../state/access.state'
import type { AccessMode } from '@avalon-initiative/pyn-common-ui'
import type { RegistrationInfo } from '../types/auth.types'
import type { AdminSettings, ServerSetup } from '../types/admin.types'

const setup = ref<ServerSetup | null>(null)
const registration = ref<RegistrationInfo | null>(null)
const emailSettings = ref<AdminSettings['email'] | null>(null)
const load = useAction()
const save = useAction()
const test = useAction()
const testResult = ref<{ delivered: boolean; error: string | null } | null>(null)

const checklist = computed(() =>
  setup.value ? accessChecklist(setup.value, registration.value) : [],
)

const readEmail = async () => {
  emailSettings.value = (await fetchAdminSettings().catch(() => null))?.email ?? null
}

onMounted(() =>
  load.attempt(async () => {
    setup.value = await fetchAccessMode()
    registration.value = await fetchRegistration().catch(() => null)
    await readEmail()
  }),
)

const sendTest = () => {
  testResult.value = null
  return test.attempt(async () => {
    testResult.value = await sendTestEmail()
    await readEmail()
  })
}

const change = (mode: AccessMode) =>
  save.attempt(async () => {
    const now = await setAccessMode(mode)
    if (setup.value) setup.value = { ...setup.value, access_mode: now.access_mode }
  })
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Server access" />
    <p v-if="load.error.value" role="alert">{{ load.error.value }}</p>
    <PynAccessMode
      v-else-if="setup"
      :mode="setup.access_mode"
      :checklist="checklist"
      :busy="save.busy.value"
      :error="save.error.value"
      @change="change"
    />
    <template v-if="emailSettings">
      <PynEmailStatus
        :mailer="emailSettings.mailer"
        :verification="emailSettings.verification"
        :last-check="emailSettings.last_check ?? null"
        :last-failure="emailSettings.last_failure ?? null"
        :last-sent-at="emailSettings.last_sent_at ?? null"
        can-test
        :testing="test.busy.value"
        :test-result="testResult"
        @test="sendTest"
      />
      <PynViewError v-if="test.error.value">{{ test.error.value }}</PynViewError>
    </template>
  </PynViewStack>
</template>
