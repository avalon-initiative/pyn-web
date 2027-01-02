import { ISSUE_TYPES, milestoneKey, parseBoardIssue } from '@avalon-initiative/pyn-common-ui'
import type {
  BoardField,
  BoardFieldOption,
  BoardTableCellRef,
  BoardTableEdit,
  BoardTableRow,
  MilestoneScope,
  Sprint,
} from '@avalon-initiative/pyn-common-ui'
import { computed, ref, watch } from 'vue'
import * as issues from '../api/issues'
import * as milestones from '../api/milestones'
import type { Schemas } from '../api/schema'
import type { BoardSource } from '../types/board.types'
import { useAction } from './action.state'
import { describeError } from './error.state'
import { useT } from './i18n.state'
import { toLabel } from './issue.state'
import { recordedNames, recordedStatuses } from './sprint.state'

type Wire = Schemas
type Item = Wire['BoardItem']

const PAGE = 50

const rowId = (i: Pick<Item, 'name'> & { issue: { number: number } }) =>
  `${i.name}#${i.issue.number}`

const teamValue = (slug: string) => `@${slug}`

const assigneesOf = (i: Wire['IssueSummary']) => [
  ...(i.assignees ?? []).map((a) => a.user),
  ...(i.team_assignees ?? []).map((t) => teamValue(t.slug)),
]

const milestoneValue = (m: Wire['IssueSummary']['milestone']) =>
  m ? milestoneKey(m.number, m.scope) : null

const userOption = (user: string): BoardFieldOption => ({
  value: user,
  label: user,
  avatar: { name: user },
})
const teamOption = (t: { slug: string; name: string }): BoardFieldOption => ({
  value: teamValue(t.slug),
  label: t.name,
  team: true,
})

/** A board's items as one list of table rows, filtered and sorted by the server. */
export function useBoardRows(opts: {
  source: BoardSource
  org: string
  board: () => Wire['Board'] | null
  sprints: () => Sprint[] | undefined
  /** Rereads the sprints, whose totals an edit here moves. */
  refreshSprints: () => Promise<void>
  /** Whether the rows are shown; unshown ones are not read. */
  active: () => boolean
  query: () => { q?: string; sort?: string; sprint?: string; group?: string }
  editable: () => boolean
  /** Whether a completed sprint is shown. */
  completed: () => boolean
}) {
  const { source, org } = opts
  const { t } = useT()
  const items = ref<Item[]>([])
  const total = ref<number>()
  const groups = ref<Wire['BoardItemGroup'][]>([])
  const after = ref<string | null>(null)
  const loading = ref(true)
  const error = ref('')
  const loadingMore = ref(false)
  const moreError = ref('')
  const pending = ref<Record<string, string[]>>({})
  const errors = ref<Record<string, Record<string, string>>>({})
  const labels = ref<Record<string, BoardFieldOption[]>>({})
  const stones = ref<Record<string, BoardFieldOption[]>>({})
  const people = ref<Record<string, BoardFieldOption[]>>({})
  const adding = useAction()
  const reader = useAction()
  const pager = useAction()
  const searches: Record<string, number> = {}
  let turn = 0

  async function load() {
    const at = ++turn
    loading.value = !items.value.length
    loadingMore.value = false
    // The old cursor belongs to the old query.
    after.value = null
    moreError.value = ''
    const ok = await reader.attempt(async () => {
      const got = await source.items({ ...opts.query(), limit: PAGE })
      if (at !== turn) return
      items.value = got.items
      total.value = got.total
      groups.value = got.groups ?? []
      after.value = got.next_after
      errors.value = {}
    })
    if (at !== turn) return
    if (!ok) items.value = []
    error.value = ok ? '' : reader.error.value
    loading.value = false
  }

  async function more() {
    if (!after.value || loadingMore.value) return
    const at = turn
    loadingMore.value = true
    moreError.value = ''
    const ok = await pager.attempt(async () => {
      const got = await source.items({ ...opts.query(), limit: PAGE, after: after.value! })
      if (at !== turn) return
      const held = new Set(items.value.map(rowId))
      items.value = [...items.value, ...got.items.filter((i) => !held.has(rowId(i)))]
      total.value = got.total
      groups.value = got.groups ?? []
      after.value = got.next_after
    })
    if (at !== turn) return
    moreError.value = ok ? '' : pager.error.value
    loadingMore.value = false
  }

  watch(
    () => JSON.stringify([opts.active(), !!opts.board(), opts.query()]),
    () => {
      if (opts.active() && opts.board()) void load()
    },
    { immediate: true },
  )

  const recorded = computed(() => recordedNames(items.value))
  const past = computed(() => opts.completed() || recorded.value.size > 0)

  const typeNames = {
    epic: () => t('boardPage.types.epic'),
    issue: () => t('boardPage.types.issue'),
    task: () => t('boardPage.types.task'),
    bug: () => t('boardPage.types.bug'),
  }

  const fields = computed<BoardField[]>(() => {
    const board = opts.board()
    const sprints = opts.sprints()
    return [
      { key: 'repo', name: t('boardPage.fields.repo'), type: 'readonly', width: '8rem' },
      {
        key: 'assignee',
        name: t('boardPage.fields.assignee'),
        type: 'multi',
        searchable: true,
        width: '11rem',
      },
      {
        key: 'status',
        name: t('boardPage.fields.status'),
        type: 'single',
        options: recordedStatuses(board?.statuses ?? [], recorded.value).map((s) => ({
          value: String(s.id),
          label: s.name,
        })),
      },
      ...(sprints
        ? [
            {
              key: 'sprint',
              name: t('boardPage.fields.sprint'),
              type: 'single' as const,
              options: sprints.map((s) => ({ value: String(s.number), label: s.title })),
            },
          ]
        : []),
      { key: 'label', name: t('boardPage.fields.label'), type: 'multi', width: '13rem' },
      { key: 'milestone', name: t('boardPage.fields.milestone'), type: 'single' },
      {
        key: 'type',
        name: t('boardPage.fields.type'),
        type: 'single',
        required: true,
        options: ISSUE_TYPES.map((value) => ({ value, label: typeNames[value]() })),
      },
    ]
  })

  function toRow(item: Item): BoardTableRow {
    const id = rowId(item)
    const issue = item.issue
    const current = {
      assignee: [
        ...(issue.assignees ?? []).map((a) => userOption(a.user)),
        ...(issue.team_assignees ?? []).map(teamOption),
      ],
      label: issue.labels.map((l) => ({
        value: String(l.id),
        label: l.name,
        color: toLabel(l).color,
      })),
      milestone: issue.milestone
        ? [{ value: milestoneValue(issue.milestone)!, label: issue.milestone.title }]
        : [],
    }
    return {
      id,
      number: issue.number,
      repo: item.name,
      title: issue.title,
      state: issue.state,
      stateReason: issue.state_reason ?? null,
      canEdit: item.can_edit && opts.editable() && !past.value,
      values: {
        repo: item.name,
        assignee: assigneesOf(issue),
        status: item.status === null ? null : String(item.status),
        sprint: item.sprint === null ? null : String(item.sprint),
        label: issue.labels.map((l) => String(l.id)),
        milestone: milestoneValue(issue.milestone),
        type: issue.type,
      },
      options: {
        assignee: people.value[id] ?? current.assignee,
        label: labels.value[item.name] ?? current.label,
        milestone: stones.value[item.name] ?? current.milestone,
      },
      pending: pending.value[id],
      errors: errors.value[id],
    }
  }

  const rows = computed(() => items.value.map(toRow))

  // The server names a group as a filter does; the table keys it by the field's value.
  function valueOf(field: string, name: string) {
    if (field === 'status') {
      const lower = name.toLowerCase()
      // A recorded name may since belong to a new status.
      const then = [...recorded.value].find(([, n]) => n.toLowerCase() === lower)
      if (then) return String(then[0])
      const options = fields.value.find((f) => f.key === field)?.options
      return options?.find((o) => o.label.toLowerCase() === lower)?.value
    }
    if (field !== 'milestone') return name
    const keys = new Set(
      items.value
        .filter((i) => i.issue.milestone?.title.toLowerCase() === name.toLowerCase())
        .map((i) => milestoneValue(i.issue.milestone)!),
    )
    // Milestones sharing a title are counted together, so neither has a count.
    return keys.size === 1 ? [...keys][0] : undefined
  }

  const groupCounts = computed(() => {
    const field = opts.query().group
    if (!field) return undefined
    const counts: Record<string, number> = {}
    for (const g of groups.value) {
      const value = g.value === null ? '' : valueOf(field, g.value)
      if (value !== undefined) counts[value] = g.count
    }
    return counts
  })

  // The counts after an edit; ones that cannot be read stay as they were.
  async function recount() {
    if (!opts.query().group) return
    const at = turn
    try {
      const got = await source.items({ ...opts.query(), limit: 1 })
      if (at === turn) groups.value = got.groups ?? []
    } catch {
      // The edit itself went through.
    }
  }

  const find = (id: string) => items.value.find((i) => rowId(i) === id)
  const replace = (id: string, next: Partial<Item>) => {
    items.value = items.value.map((i) => (rowId(i) === id ? { ...i, ...next } : i))
  }

  function fail(id: string, field: string, message: string | undefined) {
    const rest = { ...errors.value[id] }
    delete rest[field]
    errors.value = { ...errors.value, [id]: message ? { ...rest, [field]: message } : rest }
  }

  async function write(id: string, field: string, request: (item: Item) => Promise<void>) {
    const item = find(id)
    if (!item || pending.value[id]?.includes(field)) return
    pending.value = { ...pending.value, [id]: [...(pending.value[id] ?? []), field] }
    fail(id, field, undefined)
    try {
      await request(item)
      await recount()
    } catch (e) {
      fail(id, field, describeError(e))
    }
    pending.value = { ...pending.value, [id]: pending.value[id]!.filter((f) => f !== field) }
  }

  const repo = (i: Item) => ({ owner: i.owner, name: i.name })

  // Adds and removes what differs, showing the issue the server answers last.
  async function differ(
    id: string,
    before: string[],
    after: string[],
    add: (v: string) => Promise<Wire['Issue']>,
    remove: (v: string) => Promise<Wire['Issue']>,
  ) {
    for (const v of after.filter((v) => !before.includes(v))) replace(id, { issue: await add(v) })
    for (const v of before.filter((v) => !after.includes(v)))
      replace(id, { issue: await remove(v) })
  }

  const edit = ({ id, field, value }: BoardTableEdit) =>
    write(id, field, async (item) => {
      const r = repo(item)
      const n = item.issue.number
      const chosen = value === null ? [] : Array.isArray(value) ? value : [String(value)]
      const one = chosen[0]
      if (field === 'status') {
        replace(id, await source.put(item.name, n, one ? Number(one) : null))
      } else if (field === 'sprint') {
        if (one) replace(id, await source.addToSprint(Number(one), item.name, n))
        else if (item.sprint !== null) {
          await source.removeFromSprint(item.sprint, item.name, n)
          replace(id, { sprint: null })
        }
        await opts.refreshSprints()
      } else if (field === 'type') {
        replace(id, { issue: await issues.updateIssue(r, n, { type: one }) })
      } else if (field === 'label') {
        await differ(
          id,
          item.issue.labels.map((l) => String(l.id)),
          chosen,
          (v) => issues.addIssueLabel(r, n, Number(v)),
          (v) => issues.removeIssueLabel(r, n, Number(v)),
        )
      } else if (field === 'assignee') {
        await differ(
          id,
          assigneesOf(item.issue),
          chosen,
          (v) =>
            v.startsWith('@')
              ? issues.addIssueTeam(r, n, v.slice(1))
              : issues.addIssueAssignee(r, n, v),
          (v) =>
            v.startsWith('@')
              ? issues.removeIssueTeam(r, n, v.slice(1))
              : issues.removeIssueAssignee(r, n, v),
        )
      } else if (field === 'milestone') {
        const [scope, number] = one ? stoneOf(one) : []
        replace(id, {
          issue:
            number === undefined
              ? await milestones.clearIssueMilestone(r, n)
              : await milestones.setIssueMilestone(r, n, number, scope),
        })
      }
    })

  // A key is the number, or `organization:` and the number.
  const stoneOf = (key: string): [MilestoneScope, number] => {
    const [scope, number] = key.includes(':') ? key.split(':') : ['repository', key]
    return [scope as MilestoneScope, Number(number)]
  }

  const rename = ({ id, title }: { id: string; title: string }) =>
    write(id, 'title', async (item) =>
      replace(id, {
        issue: await issues.updateIssue(repo(item), item.issue.number, { title }),
      }),
    )

  async function searchPeople(id: string, item: Item, q: string) {
    const at = (searches[id] = (searches[id] ?? 0) + 1)
    // Only the latest search of a row counts, its failure included.
    const got = await issues.listAssignees(repo(item), q).catch((e) => {
      if (searches[id] === at) throw e
    })
    if (searches[id] !== at || !got) return
    people.value = {
      ...people.value,
      [id]: [...got.assignees.map((a) => userOption(a.user)), ...(got.teams ?? []).map(teamOption)],
    }
  }

  // A repository's choices are read when a cell of it opens; ones that fail leave the current values.
  async function choices({ id, field }: BoardTableCellRef, query = '') {
    const item = find(id)
    if (!item) return
    const r = repo(item)
    try {
      if (field === 'assignee') await searchPeople(id, item, query)
      else if (field === 'label') {
        const got = await issues.listLabels(r)
        labels.value = {
          ...labels.value,
          [item.name]: got.map((l) => ({
            value: String(l.id),
            label: l.name,
            color: toLabel(l).color,
          })),
        }
      } else if (field === 'milestone') {
        const got = await milestones.issueMilestones(r, 'open')
        stones.value = {
          ...stones.value,
          [item.name]: got.map((m) => ({
            value: milestoneKey(m.number, m.scope),
            label: m.title,
          })),
        }
      }
    } catch (e) {
      fail(id, field, describeError(e))
    }
  }

  /** Puts the issue named `repo#number` on the board; one already there is left as it is. */
  async function add(text: string) {
    return adding.attempt(async () => {
      const found = parseBoardIssue(text, org)
      if (!found) throw new Error(t('boardPage.add.format'))
      const number = opts.board()!.number
      const held = await issues.issueBoards(found, found.number)
      if (held.boards.some((b) => b.number === number)) throw new Error(t('boardPage.add.held'))
      await source.put(found.name, found.number, null)
      await load()
    })
  }

  return {
    rows,
    fields,
    total,
    groupCounts,
    loading,
    error,
    hasMore: computed(() => after.value !== null),
    loadingMore,
    moreError,
    adding: adding.busy,
    addError: adding.error,
    load,
    more,
    edit,
    rename,
    add,
    open: (cell: BoardTableCellRef) => choices(cell),
    search: (cell: BoardTableCellRef & { query: string }) => choices(cell, cell.query),
    issue: (id: string) => {
      const item = find(id)
      return item && { ...repo(item), number: item.issue.number }
    },
  }
}
