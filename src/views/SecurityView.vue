<script setup lang="ts">
import {
  PynAccessSessionHistory,
  PynConfirmDialog,
  PynNotices,
  PynPasskeys,
  PynPasswordPrompt,
  PynRecoveryCodes,
  PynSessionList,
  PynTotpEnrolment,
  PynTwoFactor,
  PynTwoFactorNag,
  PynViewError,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { endAllSessions, endSession, listSessions } from '../api/sessions'
import { useOwnAccessHistory } from '../state/access-history.state'
import { useSecurity } from '../state/security.state'
import { SECURITY_PATH, twoFactorDue } from '../state/two-factor.state'
import { useWebSessions } from '../state/web-sessions.state'

const s = useSecurity()
onMounted(s.load)

const KEEP_CODES = 'Your recovery codes are shown only once. Leave without saving them?'
const warnUnsaved = (e: BeforeUnloadEvent) => s.codes.value && e.preventDefault()
window.addEventListener('beforeunload', warnUnsaved)
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnUnsaved))
onBeforeRouteLeave(() => !s.codes.value || window.confirm(KEEP_CODES))
const history = useOwnAccessHistory()
const web = useWebSessions({ list: listSessions, end: endSession, endAll: endAllSessions })
onMounted(web.load)
// A changed factor ends the other sessions, so the list is read again.
watch(s.status, (_now, before) => before && web.load())
</script>

<template>
  <PynViewStack>
    <PynTwoFactorNag v-if="twoFactorDue" :required="twoFactorDue" :href="SECURITY_PATH" />
    <PynNotices :notices="s.notices.value" :busy="s.busy.value" @dismiss="s.dismiss" />
    <PynRecoveryCodes v-if="s.codes.value" :codes="s.codes.value" @saved="s.acknowledgeCodes" />
    <PynTotpEnrolment
      v-else-if="s.enrolment.value"
      :enrolment="s.enrolment.value"
      :busy="s.busy.value"
      :error="s.error.value"
      @confirm="s.confirm"
      @cancel="s.cancelTotp"
    />
    <PynPasswordPrompt
      v-else-if="s.askPassword.value"
      title="Confirm your password to add a passkey"
      :busy="s.busy.value"
      :error="s.error.value"
      @submit="s.addPasskey"
      @cancel="s.cancelPassword"
    />
    <template v-else-if="s.status.value">
      <PynTwoFactor
        :status="s.status.value"
        :has-password="s.hasPassword.value"
        :busy="s.busy.value"
        :error="s.error.value"
        @add-totp="s.startTotp"
        @remove="(id) => s.askRemoval('totp', id)"
        @regenerate-codes="s.regenerate"
      />
      <PynPasskeys
        :passkeys="s.status.value.passkeys ?? []"
        :available="s.passkeysOffered()"
        :busy="s.busy.value"
        @add="s.addPasskey()"
        @rename="(p) => s.rename(p.id, p.name)"
        @remove="(id) => s.askRemoval('passkey', id)"
      />
    </template>
    <PynViewError v-else-if="s.error.value">{{ s.error.value }}</PynViewError>
    <PynConfirmDialog
      :open="!!s.removal.value"
      :title="`Remove ${s.removal.value?.label ?? ''}?`"
      confirm-label="Remove"
      danger
      :busy="s.busy.value"
      :error="s.error.value"
      @confirm="s.confirmRemoval"
      @close="s.cancelRemoval"
    >
      <p v-if="s.removal.value?.last">
        This is your last second factor. Removing it turns two-factor authentication off and deletes
        your recovery codes.
      </p>
      <p v-else>You will no longer be able to use it to sign in or to confirm sensitive actions.</p>
    </PynConfirmDialog>
    <PynSessionList
      v-model:ending="web.ending.value"
      v-model:ending-all="web.endingAll.value"
      :sessions="web.sessions.value"
      :loading="web.loading.value"
      :busy="web.busy.value"
      :error="web.error.value"
      :dialog-error="web.dialogError.value"
      @end="web.end"
      @end-all="web.endAll"
    />
    <PynViewError v-if="history.error.value">{{ history.error.value }}</PynViewError>
    <PynAccessSessionHistory v-else-if="history.loaded.value" :sessions="history.sessions.value" />
  </PynViewStack>
</template>
