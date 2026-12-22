<script setup lang="ts">
import { PynTroubleSigningIn } from '@avalon-initiative/pyn-common-ui'
import { onMounted, ref } from 'vue'
import { fetchSignInOptions } from '../api/auth'
import { FORGOT_PASSWORD_PATH } from '../state/password-reset.state'
import { LOGIN_PATH } from '../state/sign-in.state'

const resetOn = ref(false)

onMounted(async () => {
  resetOn.value = !!(await fetchSignInOptions().catch(() => null))?.password_reset
})
</script>

<template>
  <PynTroubleSigningIn
    :forgot-password-href="resetOn ? FORGOT_PASSWORD_PATH : undefined"
    :sign-in-href="LOGIN_PATH"
  />
</template>
