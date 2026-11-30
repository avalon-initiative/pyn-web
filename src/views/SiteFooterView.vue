<script setup lang="ts">
import { PynSiteFooter } from '@avalon-initiative/pyn-common-ui'
import { computed } from 'vue'
import { MOTTO, siteFooterColumns, siteVersions } from '../state/site.state'
import { webVersion } from '../state/version.state'

const props = defineProps<{ serverVersion?: string; support: boolean }>()
const columns = computed(() => siteFooterColumns(props.support))
const versions = computed(() => siteVersions(webVersion, props.serverVersion))
</script>

<template>
  <PynSiteFooter
    brand="pyn"
    brand-href="/"
    :tagline="MOTTO"
    :columns="columns"
    copyright="Apache-2.0"
    :versions="versions"
  />
</template>
