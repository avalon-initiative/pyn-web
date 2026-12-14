<script setup lang="ts">
/* eslint-disable pyn-texts/no-raw-text */
import {
  PynPeopleList,
  PynPeopleSearch,
  PynViewHeader,
  PynViewNotice,
  PynLoading,
} from '@avalon-initiative/pyn-common-ui'
import { onMounted } from 'vue'
import { usePeople } from '../state/people.state'

const { people, next, query, loaded, busy, error, search, more } = usePeople()

onMounted(() => search(''))
</script>

<template>
  <PynViewHeader title="People" />
  <PynPeopleSearch :busy="busy" @search="search" />
  <PynViewNotice v-if="error" tone="warning">{{ error }}</PynViewNotice>
  <PynLoading v-if="!loaded && !error" />
  <PynPeopleList
    v-else-if="loaded"
    :people="people"
    :has-more="!!next"
    :busy="busy"
    :empty="query ? `No one matches “${query}”.` : 'No one to show yet.'"
    @more="more"
  />
</template>
