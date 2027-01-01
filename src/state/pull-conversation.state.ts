import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { PullEvent, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type { ServerPull } from '../types/pull.types'
import { refreshWorkCounts } from './my-work.state'
import { toPullEvents } from './pull.state'
import type { PullAction, PullScope, Stale } from './pull-scope.state'

export type PullConversationApi = Pick<
  typeof pullsApi,
  'closePull' | 'commentPull' | 'pullEvents' | 'reopenPull' | 'updatePull'
>

const EVENTS_PAGE = 100

const nextAfter = (batch: { id: string }[]) =>
  batch.length < EVENTS_PAGE ? null : (batch.at(-1)?.id ?? null)

/** The timeline, the comment form and edits to the pull request itself. */
export function usePullConversation(opts: {
  api: PullConversationApi
  target: ComputedRef<RepoRef>
  number: ComputedRef<number>
  scope: PullScope
  server: Ref<ServerPull | null>
  refresh: (p: ServerPull) => Promise<void>
  reloadPulls?: () => Promise<void>
}) {
  const { api, target, number, scope, server } = opts
  const events = ref<PullEvent[] | null>(null)
  const draft = ref('')
  const manage = scope.action()
  const titleAction = scope.action()
  const bodyAction = scope.action()
  const comment = scope.action()
  const moreEvents = scope.action()

  // The next page starts after this id; null once a page came back short.
  const eventsAfter = ref<string | null>(null)
  // Events from the server; those after it were posted here and move behind each loaded page.
  const served = ref(0)
  let eventLoads = 0
  const eventsMoreAt = computed(() =>
    events.value && events.value.length > served.value ? served.value : undefined,
  )

  async function loadEvents(stale: Stale) {
    const mine = ++eventLoads
    const batch = await api.pullEvents(target.value, number.value, undefined, EVENTS_PAGE)
    if (stale() || mine !== eventLoads) return
    events.value = toPullEvents(batch)
    served.value = events.value.length
    eventsAfter.value = nextAfter(batch)
  }

  // Adds the page that follows what the server gave; events posted here stay behind it.
  function append(page: PullEvent[]) {
    const list = events.value ?? []
    const shown = new Set(list.slice(0, served.value).map((e) => e.id))
    const fresh = page.filter((e) => !shown.has(e.id))
    const ids = new Set(fresh.map((e) => e.id))
    const posted = list.slice(served.value).filter((e) => !ids.has(e.id))
    events.value = [...list.slice(0, served.value), ...fresh, ...posted]
    served.value += fresh.length
  }

  // A review or state change adds to the end of the timeline, which may be pages past what is
  // loaded. A complete timeline takes all that is new; otherwise only that event, behind "Load more".
  async function showEvent(match: (e: PullEvent) => boolean, stale: Stale) {
    if (!events.value) await loadEvents(stale)
    const mine = eventLoads
    const complete = eventsAfter.value === null
    let after = eventsAfter.value ?? events.value?.[served.value - 1]?.id
    let found: PullEvent | undefined
    for (;;) {
      if (stale() || mine !== eventLoads || !events.value) return
      const batch = await api.pullEvents(target.value, number.value, after, EVENTS_PAGE)
      if (stale() || mine !== eventLoads || !events.value) return
      const page = toPullEvents(batch)
      if (complete) append(page)
      else found = page.filter(match).at(-1) ?? found
      const next = nextAfter(batch)
      if (!next || next === after) break
      after = next
    }
    if (found && !events.value.some((e) => e.id === found.id))
      events.value = [...events.value, found]
  }

  function loadMoreEvents() {
    const after = eventsAfter.value
    if (!after || moreEvents.busy.value) return
    return scope.forPull(moreEvents, async (stale) => {
      const mine = eventLoads
      const batch = await api.pullEvents(target.value, number.value, after, EVENTS_PAGE)
      if (stale() || mine !== eventLoads || !events.value) return
      append(toPullEvents(batch))
      // A cursor that does not move would ask for the same page forever.
      const next = nextAfter(batch)
      eventsAfter.value = next === after ? null : next
    })
  }

  const onState = (action: PullConversationApi['reopenPull']) => {
    if (manage.busy.value) return
    return scope.forPull(manage, async (stale) => {
      const p = await action(target.value, number.value)
      void refreshWorkCounts()
      if (stale()) return
      void opts.reloadPulls?.()
      await opts.refresh(p)
    })
  }

  // The page's editors close when the saved value comes back on the pull request.
  const save = (action: PullAction, change: { title: string } | { body: string }) =>
    scope.forPull(action, async (stale) => {
      const p = await api.updatePull(target.value, number.value, change)
      if (!stale()) server.value = p
    })

  async function postComment(body: string, stale: Stale) {
    const event = await api.commentPull(target.value, number.value, { body })
    if (stale()) return
    draft.value = ''
    if (events.value) events.value = [...events.value, ...toPullEvents([event])]
    if (server.value) server.value = { ...server.value, comments: server.value.comments + 1 }
  }

  const onComment = (body: string) => scope.forPull(comment, (stale) => postComment(body, stale))

  // The comment is posted first, so a refused comment leaves the pull request open.
  const closeWithComment = (body: string) =>
    scope.forPull(comment, async (stale) => {
      if (body.trim()) await postComment(body, stale)
      if (stale()) return
      const p = await api.closePull(target.value, number.value)
      void refreshWorkCounts()
      if (stale()) return
      void opts.reloadPulls?.()
      await opts.refresh(p)
    })

  function reset() {
    events.value = null
    draft.value = ''
  }

  return {
    events,
    eventsAfter,
    eventsMoreAt,
    showEvent,
    draft,
    manage,
    titleAction,
    bodyAction,
    comment,
    moreEvents,
    loadEvents,
    loadMoreEvents,
    onState,
    save,
    onComment,
    closeWithComment,
    reset,
  }
}
