<script setup lang="ts">
import { PynPasswordResetForm } from '@avalon-initiative/pyn-common-ui'
import { useRoute, useRouter } from 'vue-router'
import { resetPassword } from '../api/password'
import { PASSWORD_MIN_LENGTH, PASSWORD_RULES } from '../state/password.state'
import { FORGOT_PASSWORD_PATH, useResetForm } from '../state/password-reset.state'

const form = useResetForm({ resetPassword }, useRoute(), useRouter())
</script>

<template>
  <PynPasswordResetForm
    :busy="form.busy.value"
    :invalid-link="form.invalidLink.value"
    :weak-message="form.weakMessage.value"
    :rate-limited="form.rateLimited.value"
    :retry-after="form.retryAfter.value"
    :unavailable="form.unavailable.value"
    :failed="form.failed.value"
    :rules="PASSWORD_RULES"
    :min-length="PASSWORD_MIN_LENGTH"
    :request-href="FORGOT_PASSWORD_PATH"
    @submit="form.submit"
  />
</template>
