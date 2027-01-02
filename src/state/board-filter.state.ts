import type { FilterKey, FilterValue } from '@avalon-initiative/pyn-common-ui'
import { computed, ref } from 'vue'
import type { BoardSource } from '../types/board.types'
import { useT } from './i18n.state'

/** The keys of a board's filter and the values each offers, asked for once. */
export function useBoardFilter(source: BoardSource) {
  const { t } = useT()
  const read = ref<Record<string, string[]>>({})
  const asked = new Set<string>()

  const keys = computed<FilterKey[]>(() => [
    { key: 'status', label: t('boardPage.fields.status'), no: true },
    { key: 'assignee', label: t('boardPage.fields.assignee'), no: true, has: true },
    { key: 'label', label: t('boardPage.fields.label'), no: true, has: true },
    { key: 'repo', label: t('boardPage.fields.repo') },
    { key: 'sprint', label: t('boardPage.fields.sprint'), no: true, has: true },
    { key: 'milestone', label: t('boardPage.fields.milestone'), no: true, has: true },
    { key: 'type', label: t('boardPage.fields.type') },
    { key: 'is', label: t('boardPage.fields.state') },
  ])

  // The words the server works out anew each time.
  const rolling = computed<Record<string, FilterValue[]>>(() => ({
    assignee: [{ value: '@me', description: t('boardPage.filter.me') }],
    sprint: [
      { value: '@current', description: t('boardPage.filter.current') },
      { value: '@next', description: t('boardPage.filter.next') },
      { value: '@previous', description: t('boardPage.filter.previous') },
    ],
  }))

  const values = computed(() =>
    Object.fromEntries(
      Object.entries(read.value).map(([key, found]) => {
        const words = rolling.value[key] ?? []
        const own = new Set(words.map((w) => w.value))
        return [key, [...words, ...found.filter((v) => !own.has(v)).map((value) => ({ value }))]]
      }),
    ),
  )

  async function request(key: string) {
    if (asked.has(key)) return
    asked.add(key)
    try {
      const got = await source.filterValues(key)
      read.value = { ...read.value, [key]: got.values.map((v) => v.replace(/^"|"$/g, '')) }
    } catch {
      // Typing the value still works; the next keystroke asks again.
      asked.delete(key)
    }
  }

  return { keys, values, request }
}
