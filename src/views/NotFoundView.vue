<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import { PynPageNotFound } from '@avalon-initiative/pyn-common-ui'
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { previousPath } from '../state/navigation.state'
import { sessionKey } from '../state/context.state'

// A fresh load has no previous page, so only the home link shows.
const previous = previousPath(useRouter())
const session = inject(sessionKey, undefined)
const homeLabel = computed(() => (session?.user.value ? undefined : 'Go to the home page'))
</script>

<template>
  <PynPageNotFound
    :home-label="homeLabel"
    :back-href="previous"
    back-label="Go back to the previous page"
  />
</template>
