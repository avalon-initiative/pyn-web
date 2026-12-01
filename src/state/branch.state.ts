import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { LocationQuery } from 'vue-router'
import type { BranchOption, RefKind } from '@avalon-initiative/pyn-common-ui'
import type { Branch, ReadRef } from '../types/repo.types'
import { ApiError, describeError } from '../api/client'
import { REFRESH_MS, useRefresh } from './refresh.state'

const first = (v: LocationQuery[string] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined

/** The branch, tag or commit named by an address's `ref` or `branch`; undefined means the default branch. */
export function refParam(query: LocationQuery): string | undefined {
  return first(query.ref) ?? first(query.branch)
}

export function useRefName(): ComputedRef<string | undefined> {
  const route = useRoute()
  return computed(() => refParam(route.query))
}

/** What the server says the address's ref is, and whether it named nothing. */
export function useViewing(name: Ref<string | undefined>) {
  const viewing = ref<ReadRef | null>(null)
  const missing = ref(false)
  const kind = computed<RefKind | undefined>(() => viewing.value?.kind)
  const onBranch = computed(() => (kind.value ?? 'branch') === 'branch')

  watch(name, () => {
    viewing.value = null
    missing.value = false
  })

  const see = (r: ReadRef | undefined) => void (viewing.value = r ?? null)
  // True when the error was `ref_not_found`, which the repository page shows in place of the view.
  function fail(e: unknown): boolean {
    if (!(e instanceof ApiError && e.code === 'ref_not_found')) return false
    missing.value = true
    return true
  }

  return { viewing, missing, kind, onBranch, see, fail }
}

/** The repository's branches, kept in step with the address's ref. */
export function useBranches(
  target: Ref<{ owner: string; name: string }>,
  read: (t: { owner: string; name: string }) => Promise<Branch[]>,
) {
  const route = useRoute()
  const router = useRouter()
  const branch = useRefName()
  const branches = ref<Branch[]>([])
  const loaded = ref(false)
  const loading = ref(true)
  const error = ref('')

  const defaultName = computed(() => branches.value.find((b) => b.default)?.name ?? '')
  const current = computed(() => branch.value ?? defaultName.value)
  const options = computed<BranchOption[]>(() =>
    branches.value.map((b) => ({ name: b.name, isDefault: b.default, updatedAt: b.updated_at })),
  )
  const has = (name: string) => branches.value.some((b) => b.name === name)

  async function load(): Promise<boolean> {
    const t = target.value
    try {
      const list = await read(t)
      if (t !== target.value) return true
      branches.value = list
      loaded.value = true
      error.value = ''
      return true
    } catch (e) {
      if (t !== target.value) return true
      error.value = describeError(e)
      return false
    } finally {
      if (t === target.value) loading.value = false
    }
  }

  function select(name: string) {
    const query = { ...route.query }
    delete query.ref
    if (name === defaultName.value) delete query.branch
    else query.branch = name
    return router.push({ query })
  }

  const poll = useRefresh(load, { every: REFRESH_MS })
  watch(
    target,
    () => {
      branches.value = []
      loaded.value = false
      loading.value = true
      void poll.run()
    },
    { immediate: true },
  )

  return {
    branches,
    options,
    current,
    defaultName,
    loaded,
    has,
    loading,
    error,
    select,
    reload: poll.run,
  }
}
