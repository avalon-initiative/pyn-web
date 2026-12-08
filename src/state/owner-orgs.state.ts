import { onMounted, ref } from 'vue'
import type { OrgInfo } from '@avalon-initiative/pyn-common-ui'
import { listMyOrgs } from '../api/orgs'

/** The caller's organizations for an owner picker; empty when they cannot be read. */
export function useOwnerOrgs() {
  const orgs = ref<OrgInfo[]>([])
  onMounted(() =>
    listMyOrgs().then(
      (o) => (orgs.value = o),
      () => undefined,
    ),
  )
  return orgs
}
