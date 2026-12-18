<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynAccessSessionList,
  PynAccessSessionStartDialog,
  PynPeopleSearch,
  PynViewHeader,
  PynViewStack,
} from '@avalon-initiative/pyn-common-ui'
import { useRouter } from 'vue-router'
import { useAccessSessions } from '../state/admin-access-sessions.state'
import { reloadAt } from '../state/sign-out.state'

const router = useRouter()
const s = useAccessSessions(() => reloadAt(router.resolve('/').href))
const { sessions, target, busy, error, starting, startError } = s

s.load()
</script>

<template>
  <PynViewStack>
    <PynViewHeader title="Access Sessions" />
    <PynPeopleSearch placeholder="Account name to act as" @search="(q) => s.choose(q.trim())" />
    <PynAccessSessionStartDialog
      :open="!!target"
      :user="target"
      :busy="starting"
      :error="startError"
      @submit="s.start"
      @close="s.choose('')"
    />
    <PynAccessSessionList title="" :sessions="sessions" :busy="busy" :error="error" @end="s.end" />
  </PynViewStack>
</template>
