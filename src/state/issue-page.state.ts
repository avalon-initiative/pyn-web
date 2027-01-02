import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import { milestoneKey } from '@avalon-initiative/pyn-common-ui'
import type {
  Issue,
  IssueLabel,
  IssueStateReason,
  IssueTeam,
  IssueTimelineEntry,
  Milestone,
  MilestoneScope,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import * as api from '../api/issues'
import * as milestoneApi from '../api/milestones'
import type { Schemas } from '../api/schema'
import { useAction } from './action.state'
import { describeError } from './error.state'
import { issueKey, takeNotice } from './issue-notice.state'
import { allPages, commentId, toIssue, toLabel, toTeam, toTimeline } from './issue.state'
import { milestoneHref, toMilestone } from './milestone.state'
import { refreshWorkCounts } from './my-work.state'

type Server = Schemas['Issue']

/** One issue's page; a result or failure that arrives after the page moved is dropped. */
export function useIssuePage(opts: {
  target: ComputedRef<RepoRef>
  number: ComputedRef<number>
  me: Ref<string>
  triage: ComputedRef<boolean>
  frozen: Ref<boolean>
  changed: () => void
}) {
  const { target, number, me, triage, frozen } = opts
  const server = ref<Server | null>(null)
  const comments = ref<Schemas['IssueComment'][]>([])
  const events = ref<Schemas['IssueEvent'][]>([])
  const labels = ref<IssueLabel[]>([])
  const found = ref<Schemas['PublicIdentity'][]>([])
  const teamCandidates = ref<IssueTeam[]>([])
  const searched = ref('')
  const searchBusy = ref(false)
  const searchError = ref('')
  let searchSeq = 0
  // Null without milestones: an older server, or they could not be read.
  const milestones = ref<Milestone[] | null>(null)

  const comment = ref('')
  const commentInternal = ref(false)
  const editingTitle = ref(false)
  const titleDraft = ref('')
  const editingId = ref<string | null>(null)
  const editDraft = ref('')

  const page = useAction()
  const title = useAction()
  const edit = useAction()
  const post = useAction()
  const state = useAction()
  const assign = useAction()
  const label = useAction()
  const milestone = useAction()
  const visibility = useAction()
  const remove = useAction()
  const actions = [page, title, edit, post, state, assign, label, milestone, visibility, remove]
  let seq = 0

  const issue = computed<Issue | null>(() =>
    server.value ? toIssue(server.value, target.value) : null,
  )
  const timeline = computed<IssueTimelineEntry[]>(() =>
    toTimeline(comments.value, events.value, labels.value),
  )
  const signedIn = computed(() => !!me.value && !frozen.value)
  const editable = computed(
    () => signedIn.value && (triage.value || server.value?.author.user === me.value),
  )
  const canReopen = computed(
    () =>
      signedIn.value &&
      (triage.value ||
        (server.value?.author.user === me.value && server.value?.closed_by?.user === me.value)),
  )
  const editableComments = computed(() =>
    signedIn.value
      ? comments.value.filter((c) => c.author.user === me.value).map((c) => `c${c.id}`)
      : [],
  )
  const deletableComments = computed(() =>
    signedIn.value && triage.value ? comments.value.map((c) => `c${c.id}`) : [],
  )
  // The viewer is offered first until a search, even past the first page.
  const candidates = computed(() => {
    if (searched.value || !me.value) return found.value
    const own = found.value.find((a) => a.user === me.value) ?? { user: me.value }
    return [own, ...found.value.filter((a) => a.user !== me.value)]
  })

  // Runs `work` unless the page has moved on, in which case neither result nor failure is kept.
  function on(
    action: ReturnType<typeof useAction>,
    work: (current: () => boolean) => Promise<void>,
  ) {
    const mine = seq
    const current = () => mine === seq
    return action.attempt(async () => {
      try {
        await work(current)
      } catch (e) {
        if (current()) throw e
      }
    })
  }

  async function readTimeline(t: RepoRef, n: number) {
    return Promise.all([
      allPages(async (after) => {
        const p = await api.listIssueComments(t, n, after)
        return { items: p.comments, next: p.next_after }
      }),
      allPages(async (after) => {
        const p = await api.listIssueEvents(t, n, after)
        return { items: p.events, next: p.next_after }
      }),
    ])
  }

  // The open ones and the issue's own, which may be closed.
  async function readMilestones(t: RepoRef, held: Server['milestone']) {
    try {
      const open = await milestoneApi.issueMilestones(t, 'open')
      const key = held && milestoneKey(held.number, held.scope)
      if (held && !open.some((m) => milestoneKey(m.number, m.scope) === key)) {
        const source =
          held.scope === 'organization'
            ? milestoneApi.orgMilestones(t.owner)
            : milestoneApi.repoMilestones(t)
        open.push(await source.get(held.number))
      }
      return open.map((m) => toMilestone(m, () => milestoneHref(t, m)))
    } catch {
      return null
    }
  }

  const load = () =>
    on(page, async (current) => {
      const [t, n] = [target.value, number.value]
      const [found, [said, happened], repoLabels] = await Promise.all([
        api.getIssue(t, n),
        readTimeline(t, n),
        api.listLabels(t),
      ])
      if (!current()) return
      server.value = found
      comments.value = said
      events.value = happened
      labels.value = repoLabels.map(toLabel)
      const read = await readMilestones(t, found.milestone)
      if (current()) milestones.value = read
    })

  // Rereads the issue and its timeline after a change.
  async function refresh(current: () => boolean) {
    const [t, n] = [target.value, number.value]
    const [found, [said, happened]] = await Promise.all([api.getIssue(t, n), readTimeline(t, n)])
    const read = await readMilestones(t, found.milestone)
    if (!current()) return
    server.value = found
    comments.value = said
    events.value = happened
    milestones.value = read
  }

  // Also team only while the issue shown is, so a stale page cannot publish it.
  async function postComment(current: () => boolean, body: string, internal?: boolean) {
    const team = internal || server.value?.internal
    await api.commentIssue(target.value, number.value, { body, ...(team && { internal: true }) })
    if (current()) comment.value = ''
  }

  const submitComment = (body: string, internal?: boolean) =>
    on(post, async (current) => {
      await postComment(current, body, internal)
      await refresh(current)
    })

  const changeState = (
    body: string,
    internal: boolean | undefined,
    change: () => Promise<Server>,
  ) =>
    on(state, async (current) => {
      if (body) await postComment(current, body, internal)
      try {
        await change()
      } catch (e) {
        // The comment may have posted: show it, and keep the change's error.
        await refresh(current).catch(() => {})
        throw e
      }
      opts.changed()
      void refreshWorkCounts()
      await refresh(current)
    })
  const close = (said: { reason: IssueStateReason; body: string; internal?: boolean }) => {
    const [t, n] = [target.value, number.value]
    return changeState(said.body, said.internal, () => api.closeIssue(t, n, said.reason))
  }
  const reopen = (body: string, internal?: boolean) => {
    const [t, n] = [target.value, number.value]
    return changeState(body, internal, () => api.reopenIssue(t, n))
  }

  const saveTitle = (value: string) =>
    on(title, async (current) => {
      await api.updateIssue(target.value, number.value, { title: value })
      await refresh(current)
    })
  const saveBody = (body: string) =>
    on(edit, async (current) => {
      await api.updateIssue(target.value, number.value, { body })
      await refresh(current)
    })
  const saveComment = ({ id, body }: { id: string; body: string }) =>
    on(edit, async (current) => {
      await api.editIssueComment(target.value, number.value, commentId(id), body)
      await refresh(current)
    })

  const deleteComment = (id: string) =>
    on(remove, async (current) => {
      await api.deleteIssueComment(target.value, number.value, commentId(id))
      if (!current()) return
      comments.value = comments.value.filter((c) => `c${c.id}` !== id)
      if (editingId.value === id) editingId.value = null
      await refresh(current)
    })

  const change = (action: ReturnType<typeof useAction>, request: () => Promise<unknown>) =>
    on(action, async (current) => {
      await request()
      await refresh(current)
    })
  const setInternal = (internal: boolean) =>
    change(visibility, () => api.updateIssue(target.value, number.value, { internal }))
  const reassign = (request: () => Promise<unknown>) =>
    change(assign, async () => {
      await request()
      void refreshWorkCounts()
    })
  const addAssignee = (user: string) =>
    reassign(() => api.addIssueAssignee(target.value, number.value, user))
  const removeAssignee = (user: string) =>
    reassign(() => api.removeIssueAssignee(target.value, number.value, user))
  const addTeam = (slug: string) =>
    reassign(() => api.addIssueTeam(target.value, number.value, slug))
  const removeTeam = (slug: string) =>
    reassign(() => api.removeIssueTeam(target.value, number.value, slug))

  // Only those who may assign may ask; a newer search or page drops this one's answer.
  async function searchAssignees(query: string) {
    const mine = ++searchSeq
    const t = target.value
    searchBusy.value = true
    searchError.value = ''
    try {
      const page = await api.listAssignees(t, query)
      if (mine !== searchSeq) return
      searched.value = query
      found.value = page.assignees
      teamCandidates.value = (page.teams ?? []).map((team) => toTeam(team, t.owner))
    } catch (e) {
      if (mine === searchSeq) searchError.value = describeError(e)
    } finally {
      if (mine === searchSeq) searchBusy.value = false
    }
  }

  const addLabel = (id: number) =>
    change(label, () => api.addIssueLabel(target.value, number.value, id))
  const removeLabel = (id: number) =>
    change(label, () => api.removeIssueLabel(target.value, number.value, id))

  const setMilestone = (id: number | null, scope?: MilestoneScope) => {
    const [t, n] = [target.value, number.value]
    return change(milestone, () =>
      id === null
        ? milestoneApi.clearIssueMilestone(t, n)
        : milestoneApi.setIssueMilestone(t, n, id, scope),
    )
  }

  watch(editingId, () => (edit.error.value = ''))
  watch(editingTitle, () => (title.error.value = ''))

  watch(
    () => [target.value.owner, target.value.name, number.value].join('/'),
    () => {
      seq++
      server.value = null
      comments.value = []
      events.value = []
      milestones.value = null
      comment.value = ''
      commentInternal.value = false
      editingTitle.value = false
      editingId.value = null
      for (const a of actions) {
        a.busy.value = false
        a.error.value = ''
        a.missing.value = false
      }
      milestone.error.value = takeNotice(
        issueKey(target.value.owner, target.value.name, number.value),
      )
      void load()
    },
    { immediate: true },
  )

  watch(
    () => [target.value.owner, target.value.name, triage.value] as const,
    ([, , may]) => {
      searchSeq++
      found.value = []
      teamCandidates.value = []
      searched.value = ''
      searchBusy.value = false
      searchError.value = ''
      if (may) void searchAssignees('')
    },
    { immediate: true },
  )

  const unsent = computed(
    () =>
      (!!comment.value.trim() && !post.busy.value && !state.busy.value) ||
      (editingTitle.value &&
        titleDraft.value.trim() !== server.value?.title &&
        !title.busy.value) ||
      (editingId.value !== null && !edit.busy.value),
  )

  return {
    issue,
    timeline,
    labels,
    milestones,
    comment,
    commentInternal,
    editingTitle,
    titleDraft,
    editingId,
    editDraft,
    unsent,
    editable,
    editableComments,
    deletableComments,
    canReopen,
    signedIn,
    candidates,
    teamCandidates,
    searchBusy,
    searchError,
    searchAssignees,
    page,
    title,
    edit,
    post,
    state,
    assign,
    label,
    milestone,
    visibility,
    remove,
    deleteComment,
    setInternal,
    submitComment,
    close,
    reopen,
    saveTitle,
    saveBody,
    saveComment,
    addAssignee,
    removeAssignee,
    addTeam,
    removeTeam,
    addLabel,
    removeLabel,
    setMilestone,
  }
}
