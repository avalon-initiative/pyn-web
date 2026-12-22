<script setup lang="ts">
import { PynPasswordResetRequest } from '@avalon-initiative/pyn-common-ui'
import { requestPasswordReset } from '../api/password'
import { useResetRequest } from '../state/password-reset.state'
import { LOGIN_PATH } from '../state/sign-in.state'

const reset = useResetRequest({ requestPasswordReset })
</script>

<template>
  <PynPasswordResetRequest
    :sent="reset.sent.value"
    :busy="reset.busy.value"
    :rate-limited="reset.rateLimited.value"
    :retry-after="reset.retryAfter.value"
    :unavailable="reset.unavailable.value"
    :failed="reset.failed.value"
    :sign-in-href="LOGIN_PATH"
    @submit="reset.submit"
  />
</template>
