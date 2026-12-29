import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type {
  Issue,
  IssueLabel,
  IssueTimelineEntry,
  Milestone,
  RepoRef,
} from '@avalon-initiative/pyn-common-ui'
import * as api from '../api/issues'
import * as milestoneApi from '../api/milestones'
import { allMembers } from '../api/repos'
import type { Schemas } from '../api/schema'
import { useAction } from './action.state'
import { allPages, commentId, toIssue, toLabel, toTimeline } from './issue.state'
import { toMilestone } from './milestone.state'

type Server = Schemas['Issue']

/** One issue's page; a result or failure that arrives after the page moved is dropped. */
export function useIssuePage(opts: {
  target: ComputedRef<RepoRef>
  number: ComputedRef<number>
  me: Ref<string>
  triage: ComputedRef<boolean>
  canList: ComputedRef<boolean>
  frozen: Ref<boolean>
  changed: () => void
}) {
  const { target, number, me, triage, frozen } = opts
  const server = ref<Server | null>(null)
  const comments = ref<Schemas['IssueComment'][]>([])
  const events = ref<Schemas['IssueEvent'][]>([])
  const labels = ref<IssueLabel[]>([])
  const members = ref<string[]>([])
  // Null without milestones: an older server, or they could not be read.
  const milestones = ref<Milestone[] | null>(null)

  const comment = ref('')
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
  const actions = [page, title, edit, post, state, assign, label, milestone]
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
  const candidates = computed(() => [...new Set([me.value, ...members.value])].filter(Boolean))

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
  async function readMilestones(t: RepoRef, own?: number) {
    try {
      const open = await milestoneApi.allMilestones(t, 'open')
      if (own !== undefined && !open.some((m) => m.number === own))
        open.push(await milestoneApi.getMilestone(t, own))
      return open.map((m) => toMilestone(m, t))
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
      const read = await readMilestones(t, found.milestone?.number)
      if (current()) milestones.value = read
    })

  // Rereads the issue and its timeline after a change.
  async function refresh(current: () => boolean) {
    const [t, n] = [target.value, number.value]
    const [found, [said, happened]] = await Promise.all([api.getIssue(t, n), readTimeline(t, n)])
    const read = await readMilestones(t, found.milestone?.number)
    if (!current()) return
    server.value = found
    comments.value = said
    events.value = happened
    milestones.value = read
  }

  async function postComment(current: () => boolean, body: string) {
    await api.commentIssue(target.value, number.value, body)
    if (current()) comment.value = ''
  }

  const submitComment = (body: string) =>
    on(post, async (current) => {
      await postComment(current, body)
      await refresh(current)
    })

  const changeState = (body: string, change: () => Promise<Server>) =>
    on(state, async (current) => {
      if (body) await postComment(current, body)
      try {
        await change()
      } catch (e) {
        // The comment may have posted: show it, and keep the change's error.
        await refresh(current).catch(() => {})
        throw e
      }
      opts.changed()
      await refresh(current)
    })
  const close = (reason: 'completed' | 'not_planned', body: string) => {
    const [t, n] = [target.value, number.value]
    return changeState(body, () => api.closeIssue(t, n, reason))
  }
  const reopen = (body: string) => {
    const [t, n] = [target.value, number.value]
    return changeState(body, () => api.reopenIssue(t, n))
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

  const change = (action: ReturnType<typeof useAction>, request: () => Promise<unknown>) =>
    on(action, async (current) => {
      await request()
      await refresh(current)
    })
  const addAssignee = (user: string) =>
    change(assign, () => api.addIssueAssignee(target.value, number.value, user))
  const removeAssignee = (user: string) =>
    change(assign, () => api.removeIssueAssignee(target.value, number.value, user))
  const addLabel = (id: number) =>
    change(label, () => api.addIssueLabel(target.value, number.value, id))
  const removeLabel = (id: number) =>
    change(label, () => api.removeIssueLabel(target.value, number.value, id))

  const setMilestone = (id: number | null) => {
    const [t, n] = [target.value, number.value]
    return change(milestone, () =>
      id === null
        ? milestoneApi.clearIssueMilestone(t, n)
        : milestoneApi.setIssueMilestone(t, n, id),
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
      editingTitle.value = false
      editingId.value = null
      for (const a of actions) {
        a.busy.value = false
        a.error.value = ''
        a.missing.value = false
      }
      void load()
    },
    { immediate: true },
  )

  // Only those who manage members may list them; others can assign themselves.
  watch(
    () => [target.value.owner, target.value.name, opts.canList.value] as const,
    async ([owner, name, may]) => {
      members.value = []
      if (!may) return
      try {
        const found = await allMembers({ owner, name })
        if (owner === target.value.owner && name === target.value.name)
          members.value = found.map((m) => m.user)
      } catch {
        // Without the list only the viewer is offered.
      }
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
    editingTitle,
    titleDraft,
    editingId,
    editDraft,
    unsent,
    editable,
    editableComments,
    canReopen,
    signedIn,
    candidates,
    page,
    title,
    edit,
    post,
    state,
    assign,
    label,
    milestone,
    submitComment,
    close,
    reopen,
    saveTitle,
    saveBody,
    saveComment,
    addAssignee,
    removeAssignee,
    addLabel,
    removeLabel,
    setMilestone,
  }
}
