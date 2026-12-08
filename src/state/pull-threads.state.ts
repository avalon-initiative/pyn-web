import { computed, ref } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type {
  DiffDiscussion,
  DiffLineRef,
  PullLineComment,
  PullThread,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import type * as pullsApi from '../api/pulls'
import type { ServerRepoDiff } from '../types/pull.types'
import { toThread } from './pull.state'
import type { pullAbilities } from './pull.state'
import type { PullScope, Stale } from './pull-scope.state'

export type PullThreadsApi = Pick<
  typeof pullsApi,
  'createThread' | 'listThreads' | 'replyThread' | 'resolveThread' | 'unresolveThread'
>

/** Review conversations on the diff, with the comments held back for the next review. */
export function usePullThreads(opts: {
  api: PullThreadsApi
  target: ComputedRef<RepoRef>
  number: ComputedRef<number>
  scope: PullScope
  me: Ref<string>
  frozen: Ref<boolean>
  abilities: ComputedRef<ReturnType<typeof pullAbilities>>
  isOpen: ComputedRef<boolean>
  diff: Ref<ServerRepoDiff | null>
  seenHead: () => string | null
  onHeadMoved: (e: unknown, stale: Stale) => Promise<void>
}) {
  const { api, target, number, scope, me, frozen, abilities, isOpen, diff } = opts
  const threads = ref<PullThread[] | null>(null)
  const pending = ref<PullLineComment[]>([])
  const composing = ref<DiffLineRef | null>(null)
  const replying = ref<number | null>(null)
  const acting = ref<number | null>(null)
  const lineDraft = ref('')
  const threadAction = scope.action()
  const threadsLoad = scope.action()

  const discussion = computed<DiffDiscussion | undefined>(() =>
    threads.value
      ? {
          threads: threads.value,
          pending: pending.value,
          canComment: abilities.value.canComment && isOpen.value && !!diff.value,
          canReply: abilities.value.canComment,
          canResolve: abilities.value.canResolveAny,
          me: me.value || undefined,
          composing: composing.value,
          replying: replying.value,
          acting: acting.value,
          draft: lineDraft.value,
          frozen: frozen.value,
          busy: threadAction.busy.value,
          error: threadAction.error.value || undefined,
          owner: target.value.owner,
          name: target.value.name,
        }
      : undefined,
  )

  // Only the latest load lands: a refresh can start one while an older one is in flight.
  let threadLoads = 0
  async function loadThreads(stale: Stale) {
    const mine = ++threadLoads
    const list = (await api.listThreads(target.value, number.value)).map(toThread)
    if (!stale() && mine === threadLoads) threads.value = list
  }

  function setThread(next: PullThread) {
    threads.value = (threads.value ?? []).map((t) => (t.id === next.id ? next : t))
  }

  const onLineComment = (c: PullLineComment) =>
    scope.forPull(threadAction, async (stale) => {
      try {
        const made = await api.createThread(target.value, number.value, {
          ...c,
          commit: opts.seenHead(),
        })
        if (stale()) return
        threads.value = [...(threads.value ?? []), toThread(made)]
        composing.value = null
        lineDraft.value = ''
      } catch (e) {
        await opts.onHeadMoved(e, stale)
        throw e
      }
    })

  function onPend(c: PullLineComment) {
    pending.value = [...pending.value, c]
    composing.value = null
    lineDraft.value = ''
  }

  const onDiscard = (c: PullLineComment) => (pending.value = pending.value.filter((p) => p !== c))

  const onReply = (r: { thread: number; body: string }) =>
    scope.forPull(threadAction, async (stale) => {
      const reply = await api.replyThread(target.value, number.value, r.thread, r.body)
      if (stale()) return
      const t = threads.value?.find((x) => x.id === r.thread)
      if (t) setThread({ ...t, comments: [...t.comments, reply] })
      replying.value = null
    })

  const onResolve = (thread: number, resolved: boolean) => {
    acting.value = thread
    replying.value = null
    return scope.forPull(threadAction, async (stale) => {
      const t = target.value
      const n = number.value
      const next = resolved
        ? await api.resolveThread(t, n, thread)
        : await api.unresolveThread(t, n, thread)
      if (stale()) return
      setThread(toThread(next))
      acting.value = null
    })
  }

  function onCompose(line: DiffLineRef | null) {
    threadAction.error.value = ''
    acting.value = null
    const key = (l: DiffLineRef | null) => (l ? `${l.path}:${l.side}:${l.line}` : '')
    if (key(line) !== key(composing.value)) lineDraft.value = ''
    composing.value = line
  }

  function onReplyTo(thread: number | null) {
    threadAction.error.value = ''
    acting.value = null
    replying.value = thread
  }

  function reset() {
    threads.value = null
    pending.value = []
    composing.value = null
    replying.value = null
    acting.value = null
    lineDraft.value = ''
  }

  return {
    threads,
    pending,
    lineDraft,
    threadsLoad,
    discussion,
    loadThreads,
    onLineComment,
    onPend,
    onDiscard,
    onReply,
    onResolve,
    onCompose,
    onReplyTo,
    reset,
  }
}
