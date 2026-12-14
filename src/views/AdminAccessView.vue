<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynAccessMode,
  PynEmailStatus,
  PynRegistrationMode,
  PynViewError,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import { computed, onMounted, ref } from 'vue'
import {
  fetchAccessMode,
  fetchAdminSettings,
  fetchRegistrationSettings,
  sendTestEmail,
  setAccessMode,
  setRegistrationMode,
} from '../api/admin'
import { fetchRegistration } from '../api/auth'
import { useAction } from '../state/action.state'
import { accessChecklist, signUpProtections } from '../state/access.state'
import type { AccessMode, RegistrationMode } from '@avalon-initiative/pyn-common-ui'
import type { RegistrationInfo } from '../types/auth.types'
import type { AdminSettings, ServerSetup } from '../types/admin.types'

const setup = ref<ServerSetup | null>(null)
const registration = ref<RegistrationInfo | null>(null)
// Whether `registration` came from the administrator endpoint.
const configured = ref(false)
const emailSettings = ref<AdminSettings['email'] | null>(null)
const load = useAction()
const save = useAction()
const saveRegistration = useAction()
const test = useAction()
const testResult = ref<{ delivered: boolean; error: string | null } | null>(null)

const checklist = computed(() =>
  setup.value ? accessChecklist(setup.value, registration.value) : [],
)
const protections = computed(() => signUpProtections(registration.value, configured.value))

const readEmail = async () => {
  emailSettings.value = (await fetchAdminSettings().catch(() => null))?.email ?? null
}

const readRegistration = async () => {
  const settings = await fetchRegistrationSettings().catch(() => null)
  configured.value = !!settings
  registration.value = settings ?? (await fetchRegistration().catch(() => null))
}

onMounted(() =>
  load.attempt(async () => {
    setup.value = await fetchAccessMode()
    await readRegistration()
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

const changeRegistration = (mode: RegistrationMode) =>
  saveRegistration.attempt(async () => {
    const now = await setRegistrationMode(mode)
    registration.value = now
    if (setup.value) setup.value = { ...setup.value, registration: now.registration }
  })
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Server access" />
    <PynViewError v-if="load.error.value">{{ load.error.value }}</PynViewError>
    <PynAccessMode
      v-else-if="setup"
      :mode="setup.access_mode"
      :checklist="checklist"
      :busy="save.busy.value"
      :error="save.error.value"
      @change="change"
    />
    <PynRegistrationMode
      v-if="registration"
      :registration="registration.registration"
      :protections="protections"
      :busy="saveRegistration.busy.value"
      :error="saveRegistration.error.value"
      @change="changeRegistration"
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
