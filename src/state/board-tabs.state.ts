import type { BoardViewTab } from '@avalon-initiative/pyn-common-ui'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { LocationQuery } from 'vue-router'
import { ApiError } from '../api/client'
import type { Schemas } from '../api/schema'
import type { BoardSource } from '../types/board.types'
import { useAction } from './action.state'
import { DEFAULT_VIEW, VIEW_KEYS, changed, sortOf, useBoardView } from './board-view.state'
import type { BoardViewSaved } from './board-view.state'
import { useT } from './i18n.state'

type Wire = Schemas
type View = Wire['BoardView']

/** The tab shown while a board has no saved view. */
const UNSAVED = 'default'
const NAME_MAX = 64

const toSaved = (v: View): BoardViewSaved => ({
  layout: v.layout,
  group: v.group,
  sort: sortOf(v.sort ?? ''),
  hidden: v.hidden_fields,
  order: v.column_order,
  filter: v.filter,
})

/** A board's saved views as tabs, with the view shown and its unsaved changes. */
export function useBoardTabs(source: BoardSource) {
  const { t } = useT()
  const route = useRoute()
  const router = useRouter()
  const views = ref<View[]>([])
  const reader = useAction()
  const writer = useAction()
  const stale = ref(false)

  const current = computed(
    () => views.value.find((v) => String(v.id) === route.query.view) ?? views.value[0],
  )
  const active = computed(() => (current.value ? String(current.value.id) : UNSAVED))
  const saved = () => (current.value ? toSaved(current.value) : DEFAULT_VIEW)
  const shown = useBoardView(saved, () => (current.value ? active.value : undefined))

  const list = computed<BoardViewTab[]>(() =>
    views.value.length
      ? views.value.map((v) => ({ id: String(v.id), name: v.name, layout: v.layout }))
      : [{ id: UNSAVED, name: t('boardPage.views.table'), layout: 'table' }],
  )
  const nameOf = (id: string | undefined) => list.value.find((v) => v.id === id)?.name ?? ''

  // The address without the changes to a view.
  const clean = (): LocationQuery =>
    Object.fromEntries(
      Object.entries(route.query).filter(
        ([key]) => !(VIEW_KEYS as readonly string[]).includes(key),
      ),
    )
  const select = (id: string) => router.replace({ query: { ...clean(), view: id } })
  const discard = () => router.replace({ query: clean() })

  // Drops the parameters the saved view now says itself.
  function tidy() {
    const keep = changed(shown.words.value, saved())
    const query = clean()
    for (const key of keep) query[key] = shown.words.value[key]
    if (current.value) query.view = active.value
    return router.replace({ query })
  }

  const load = () =>
    reader.attempt(async () => {
      views.value = (await source.views()).views
    })

  const put = (view: View) => {
    const at = views.value.findIndex((v) => v.id === view.id)
    views.value = at < 0 ? [...views.value, view] : views.value.map((v, i) => (i === at ? view : v))
  }

  const clearError = () => {
    stale.value = false
    reader.error.value = ''
    writer.error.value = ''
  }

  // A view changed or deleted by someone else is read again; the address keeps the local changes.
  function write(request: () => Promise<void>) {
    if (writer.busy.value) return Promise.resolve(false)
    clearError()
    return writer.attempt(async () => {
      try {
        await request()
      } catch (e) {
        if (!(e instanceof ApiError)) throw e
        if (e.code !== 'board_view_stale' && e.code !== 'board_view_not_found') throw e
        await load()
        if (e.code !== 'board_view_stale') throw e
        stale.value = true
      }
    })
  }

  // The first write to a board without views saves its default one.
  async function ensure() {
    if (current.value) return current.value
    const made = await source.createView({ name: t('boardPage.views.table') })
    put(made)
    return made
  }

  async function saveChanges() {
    const view = await ensure()
    // What was not changed is left out, so a filter with hidden names stays as stored.
    const words = shown.words.value
    const keys = changed(words, toSaved(view))
    if (keys.length) {
      const body: Wire['UpdateBoardView'] = { version: view.version }
      for (const key of keys) {
        if (key === 'q') body.filter = words.q
        else if (key === 'layout') body.layout = shown.view.value.layout
        else if (key === 'group') body.group = words.group || null
        else if (key === 'sort') body.sort = words.sort || null
        else if (key === 'hidden') body.hidden_fields = shown.view.value.hidden
        else body.column_order = shown.view.value.order
      }
      put(await source.editView(view.id, body))
    }
    await tidy()
  }

  const save = () => write(saveChanges)

  const create = () =>
    write(async () => {
      await ensure()
      const made = await source.createView({ name: t('boardPage.views.new') })
      put(made)
      await select(String(made.id))
    })

  // The copy takes the unsaved changes with it.
  const duplicate = (id: string) =>
    write(async () => {
      const from = await ensure()
      const name = t('boardPage.views.copy', { name: from.name })
      const words = shown.words.value
      const kept = changed(words, saved())
      const made = await source.createView({
        name: Array.from(name).slice(0, NAME_MAX).join(''),
        from: id === UNSAVED ? from.id : Number(id),
      })
      put(made)
      const query = clean()
      for (const key of kept) query[key] = words[key]
      await router.replace({ query: { ...query, view: String(made.id) } })
      if (kept.length) await saveChanges()
    })

  const rename = ({ id, name }: { id: string; name: string }) =>
    write(async () => {
      if (id === UNSAVED) {
        put(await source.createView({ name }))
        return
      }
      const view = views.value.find((v) => String(v.id) === id)
      if (view) put(await source.editView(view.id, { version: view.version, name }))
    })

  const remove = (id: string) =>
    write(async () => {
      const at = views.value.findIndex((v) => String(v.id) === id)
      if (at < 0) return
      const was = active.value
      await source.deleteView(Number(id))
      views.value = views.value.filter((v) => String(v.id) !== id)
      const next = views.value[Math.max(0, at - 1)]
      if (was !== id) return
      await router.replace({ query: { ...clean(), view: next && String(next.id) } })
    })

  const reorder = (ids: string[]) =>
    write(async () => {
      const before = views.value
      // Without an id in the address the first tab is shown, whichever it becomes.
      await router.replace({ query: { ...route.query, view: active.value } })
      views.value = ids.flatMap((id) => before.filter((v) => String(v.id) === id))
      try {
        views.value = (await source.orderViews(ids.map(Number))).views
      } catch (e) {
        views.value = before
        throw e
      }
    })

  return {
    ...shown,
    list,
    active,
    nameOf,
    saving: writer.busy,
    error: computed(() =>
      stale.value ? t('boardPage.views.stale') : writer.error.value || reader.error.value,
    ),
    clearError,
    load,
    select,
    discard,
    save,
    create,
    duplicate,
    rename,
    remove,
    reorder,
  }
}
