import { orgPath, teamPath } from '@avalon-initiative/pyn-common-ui'
import type {
  Board,
  BoardAdd,
  BoardCard,
  BoardColumnData,
  BoardEdit,
  BoardIssueRef,
  BoardMove,
  BoardReorder,
  BoardSettings,
  BoardStatus,
  IssueStateReason,
  SprintDraft,
  SprintEdit,
  SprintEnd,
  SprintFilter,
  TeamInfo,
} from '@avalon-initiative/pyn-common-ui'
import { computed, ref, watch } from 'vue'
import { ApiError } from '../api/client'
import type { Schemas } from '../api/schema'
import type { BoardSettingsSource, BoardSource } from '../types/board.types'
import { useAction } from './action.state'
import { useT } from './i18n.state'
import { toIssueSummary } from './issue.state'
import { inSprintView, isCompleted, recordedNames, sprintQuery, useSprints } from './sprint.state'

type Wire = Schemas

export const toBoard = (b: Wire['Board'], org: string, teams: TeamInfo[]): Board => ({
  number: b.number,
  title: b.title,
  description: b.description,
  scope: b.scope,
  team: b.team
    ? {
        slug: b.team,
        name: teams.find((t) => t.slug === b.team)?.name ?? b.team,
        href: teamPath(org, b.team),
      }
    : null,
  statuses: b.statuses.map((s) => ({ id: s.id, name: s.name, closesAs: s.closes_as })),
  href: orgPath(org, `boards/${b.number}`),
})

/** The teams the user leads; a board of one is theirs to create. */
export const ledTeams = (teams: TeamInfo[], user: string) =>
  teams.filter((t) => t.member_roles?.some((m) => m.user === user && m.role === 'lead'))

const toCard = (i: Wire['BoardItem']): BoardCard => ({
  owner: i.owner,
  name: i.name,
  issue: toIssueSummary(i.issue, i),
  status: i.status,
  sprint: i.sprint,
  carriedOver: i.carried_over ?? undefined,
})

const keyOf = (owner: string, name: string, number: number) => `${owner}/${name}#${number}`
const cardKey = (c: BoardCard) => keyOf(c.owner, c.name, c.issue.number)

const filterOf = (status: number | null) => (status === null ? 'none' : String(status))

const emptyColumn = (status: number | null): BoardColumnData => ({ status, items: [], count: 0 })

export interface BoardViewQuery {
  q?: string
  sort?: string
}

export interface UseBoardOptions {
  wanted?: () => SprintFilter
  query?: () => BoardViewQuery
  /** Whether the columns are shown; without them no issues are read for them. */
  columnar?: () => boolean
}

const PAGE = 30
const MAX_PAGE = 100

/** One board with a page of issues per column, and its writes. */
export function useBoard(
  source: BoardSource,
  { wanted = () => 'all', query = () => ({}), columnar = () => true }: UseBoardOptions = {},
) {
  const board = ref<Wire['Board'] | null>(null)
  const columns = ref<BoardColumnData[]>([])
  const cursors = new Map<number | null, string>()
  const page = useAction()
  // Made here, since useAction injects the session and only setup can.
  const reader = useAction()
  const add = useAction()
  const move = useAction()
  const remove = useAction()
  const statusAdd = useAction()
  const statusRename = useAction()
  const statusReorder = useAction()
  const statusDelete = useAction()
  const statusClose = useAction()
  const edit = useAction()
  const destroy = useAction()
  const sprintWrites = {
    create: useAction(),
    edit: useAction(),
    start: useAction(),
    complete: useAction(),
    delete: useAction(),
  }
  const joining = useAction()
  const leaving = useAction()
  const sprints = useSprints(source)
  const { t } = useT()
  const writes = [
    add,
    move,
    remove,
    statusAdd,
    statusRename,
    statusReorder,
    statusDelete,
    statusClose,
    edit,
    destroy,
    joining,
    leaving,
    ...Object.values(sprintWrites),
  ]
  const reading = ref(0)
  const busy = computed(() => reading.value > 0 || writes.some((w) => w.busy.value))

  // What is shown: a sprint the board does not have shows all issues.
  const filter = computed<SprintFilter>(() => {
    const want = wanted()
    if (!sprints.list.value?.length) return 'all'
    if (typeof want !== 'number') return want
    return sprints.list.value.some((s) => s.number === want) ? want : 'all'
  })
  const recorded = ref(new Map<number, string>())
  // Showing how a sprint ended, where statuses are history.
  const past = computed(
    () => isCompleted(sprints.list.value, filter.value) || recorded.value.size > 0,
  )
  const remember = (items: Wire['BoardItem'][]) =>
    (recorded.value = new Map([...recorded.value, ...recordedNames(items)]))

  // The filter the columns hold, and a count that voids replies to earlier reads.
  let readAs: SprintFilter = 'all'
  let turn = 0

  const column = (status: number | null) => columns.value.find((c) => c.status === status)
  const idsOf = (b: Wire['Board']) => [null, ...b.statuses.map((s) => s.id)]

  function applyCounts(counts: Wire['BoardItemPage']['counts']) {
    for (const c of counts) {
      const found = column(c.status)
      if (found) found.count = c.count
    }
  }

  async function fill(status: number | null, limit?: number) {
    const target = column(status)
    if (!target) return
    const at = turn
    const got = await source.items({
      status: filterOf(status),
      sprint: sprintQuery(readAs),
      ...query(),
      limit,
    })
    if (at !== turn) return
    remember(got.items)
    target.items = got.items.map(toCard)
    target.hasMore = got.next_after !== null
    if (got.next_after) cursors.set(status, got.next_after)
    // A completed sprint counts statuses removed since, which get columns of their own.
    const added = got.counts.flatMap((c) =>
      past.value && c.status !== null && c.count && !column(c.status) ? [c.status] : [],
    )
    columns.value = [
      ...columns.value,
      ...added.map((id) => ({ ...emptyColumn(id), loading: true })),
    ]
    applyCounts(got.counts)
    await Promise.all(added.map(read))
  }

  /** A column that fails says so by itself. */
  async function read(status: number | null) {
    const at = turn
    const ok = await reader.attempt(() => fill(status))
    const target = column(status)
    if (!target || at !== turn) return
    target.loading = false
    target.error = ok ? undefined : reader.error.value
  }

  async function load() {
    reading.value++
    await page.attempt(async () => {
      const [got] = await Promise.all([source.get(), sprints.load()])
      readAs = filter.value
      recorded.value = new Map()
      const wants = columnar()
      columns.value = idsOf(got).map((id) => ({ ...emptyColumn(id), loading: wants }))
      board.value = got
      if (wants) await Promise.all(idsOf(got).map(read))
    })
    reading.value--
  }

  /** Every column from its first page, for another filter or after issues changed sprint. */
  async function reread() {
    readAs = filter.value
    turn++
    cursors.clear()
    recorded.value = new Map()
    move.error.value = ''
    if (!columnar() || !board.value) return
    columns.value = idsOf(board.value).map((id) => ({ ...emptyColumn(id), loading: true }))
    reading.value++
    await Promise.all(columns.value.map((c) => read(c.status)))
    reading.value--
  }

  watch(filter, (next) => {
    if (board.value && next !== readAs) void reread()
  })
  watch(
    () => JSON.stringify([columnar(), query()]),
    () => {
      if (board.value) void reread()
    },
  )

  async function more(status: number | null) {
    const target = column(status)
    const after = cursors.get(status)
    if (!target?.hasMore || !after || target.loadingMore) return
    target.loadingMore = true
    const at = turn
    const ok = await reader.attempt(async () => {
      const got = await source.items({
        status: filterOf(status),
        sprint: sprintQuery(readAs),
        ...query(),
        after,
      })
      if (at !== turn) return
      remember(got.items)
      const shown = new Set(columns.value.flatMap((c) => c.items.map(cardKey)))
      target.items = [
        ...target.items,
        ...got.items.map(toCard).filter((c) => !shown.has(cardKey(c))),
      ]
      target.hasMore = got.next_after !== null
      if (got.next_after) cursors.set(status, got.next_after)
      applyCounts(got.counts)
    })
    target.loadingMore = false
    target.error = ok ? undefined : reader.error.value
  }

  const clearErrors = () => writes.forEach((w) => (w.error.value = ''))

  function write(action: ReturnType<typeof useAction>, request: () => Promise<void>) {
    if (busy.value) return Promise.resolve(false)
    clearErrors()
    return action.attempt(request)
  }

  // The counts after a write; one that cannot be read leaves them as they were.
  async function recount() {
    const at = turn
    try {
      const got = await source.items({ limit: 1, sprint: sprintQuery(readAs), q: query().q })
      if (at === turn) applyCounts(got.counts)
    } catch {
      // The write itself went through.
    }
  }

  function drop(key: string) {
    for (const c of columns.value) c.items = c.items.filter((i) => cardKey(i) !== key)
  }

  function place(card: BoardCard) {
    const key = cardKey(card)
    const target = column(card.status)
    const at = target?.items.findIndex((i) => cardKey(i) === key) ?? -1
    if (target && at >= 0) {
      target.items = target.items.map((i) => (cardKey(i) === key ? card : i))
      return
    }
    drop(key)
    if (target) target.items = [...target.items, card]
  }

  // Only the server knows where a card belongs in the board's order, and whether it still matches.
  async function arrange(status: number | null) {
    const target = column(status)
    if (!target) return
    try {
      await fill(status, Math.min(MAX_PAGE, Math.max(PAGE, target.items.length)))
    } catch {
      // The write itself went through.
    }
  }

  const settle = () => Promise.all([recount(), sprints.refresh()])

  const held = (key: string) =>
    columns.value.flatMap((c) => c.items).find((i) => cardKey(i) === key)

  /** The card as shown before a request; the one shown now if the view was read again meanwhile. */
  function holding(key: string) {
    const at = turn
    const before = held(key)
    return () => (at === turn ? before : held(key))
  }

  // A card stays while it matches the view, as long as its sprint did not change,
  // or once shown in a completed sprint, which still held it.
  function keep(card: BoardCard, before?: BoardCard) {
    // A card of a completed sprint stays as it ended; only its current sprint changes.
    if (past.value && before) place({ ...before, sprint: card.sprint })
    else if (
      inSprintView(card, readAs, sprints.list.value) ||
      (before && before.sprint === card.sprint)
    )
      place({ ...card, carriedOver: before?.carriedOver })
    else drop(cardKey(card))
  }

  // Shows a move before the server answers; the returned function takes it back.
  function shift(to: BoardMove | BoardReorder) {
    const key = keyOf(to.owner, to.name, to.number)
    const card = held(key)
    if (!card) return () => {}
    const at = turn
    const before = columns.value.map((c) => ({ status: c.status, items: c.items, count: c.count }))
    const source = column(card.status)
    const target = column(to.status)
    drop(key)
    if (target) {
      const behind = to.after && keyOf(to.after.owner, to.after.name, to.after.number)
      const found = target.items.findIndex((c) => cardKey(c) === behind)
      const index = to.after === null ? 0 : found < 0 ? target.items.length : found + 1
      target.items = [
        ...target.items.slice(0, index),
        { ...card, status: to.status },
        ...target.items.slice(index),
      ]
    }
    if (source !== target) {
      if (source) source.count--
      if (target) target.count++
    }
    return () => {
      if (at !== turn) return
      for (const was of before) {
        const c = column(was.status)
        if (c) Object.assign(c, { items: was.items, count: was.count })
      }
    }
  }

  async function relocate(to: BoardMove | BoardReorder) {
    const before = holding(keyOf(to.owner, to.name, to.number))
    const old = before()
    const back = shift(to)
    let item: Wire['BoardItem']
    try {
      item =
        to.after === undefined
          ? await source.put(to.name, to.number, to.status)
          : await source.move(to.name, to.number, {
              status: 'from' in to ? to.status : undefined,
              after: to.after && { repo: to.after.name, issue: to.after.number },
            })
    } catch (e) {
      back()
      throw e
    }
    const live = toCard(item)
    keep(live, old)
    const card = past.value && old ? old : live
    // A page read after a reorder would start from a cursor of the old order.
    if (to.after !== undefined || old?.status !== card.status) await arrange(card.status)
    await settle()
  }

  async function put(to: BoardAdd) {
    const before = holding(keyOf(to.owner, to.name, to.number))
    let item = await source.put(to.name, to.number, to.status)
    const sprint = to.sprint
    if (sprint != null)
      await joining.attempt(async () => {
        item = await source.addToSprint(sprint, to.name, to.number)
      })
    const live = toCard(item)
    const old = before()
    keep(live, old)
    const card = past.value && old ? old : live
    if (old?.status !== card.status) await arrange(card.status)
    await settle()
  }

  function changeStatus(to: BoardMove) {
    if (!past.value) return write(move, () => relocate(to))
    move.error.value = t('boardPage.past.move')
    return Promise.resolve(false)
  }

  // An add writes the issue's status, which a completed sprint does not show.
  function addIssue(to: BoardAdd) {
    if (!past.value) return write(add, () => put(to))
    add.error.value = t('boardPage.past.add')
    return Promise.resolve(false)
  }

  const take = (issue: BoardIssueRef) =>
    write(remove, async () => {
      await source.remove(issue.name, issue.number)
      drop(keyOf(issue.owner, issue.name, issue.number))
      await settle()
    })

  const join = (to: BoardIssueRef & { sprint: number }) =>
    write(joining, async () => {
      const before = holding(keyOf(to.owner, to.name, to.number))
      const item = await source.addToSprint(to.sprint, to.name, to.number)
      keep(toCard(item), before())
      await settle()
    })

  const leave = (from: BoardIssueRef & { sprint: number }) =>
    write(leaving, async () => {
      await source.removeFromSprint(from.sprint, from.name, from.number)
      const before = held(keyOf(from.owner, from.name, from.number))
      if (before) keep({ ...before, sprint: null }, before)
      await settle()
    })

  const createSprint = (s: SprintDraft) =>
    write(sprintWrites.create, async () =>
      sprints.upsert(
        await source.createSprint({ title: s.title, starts_on: s.startsOn, ends_on: s.endsOn }),
      ),
    )

  const editSprint = ({ number, ...change }: SprintEdit) =>
    write(sprintWrites.edit, async () =>
      sprints.upsert(
        await source.editSprint(number, {
          title: change.title,
          starts_on: change.startsOn,
          ends_on: change.endsOn,
        }),
      ),
    )

  const startSprint = (number: number) =>
    write(sprintWrites.start, async () => {
      sprints.upsert(await source.startSprint(number))
      await reread()
    })

  // Each rereads at once, before the filter's watcher would.
  const completeSprint = ({ number, moveTo }: SprintEnd) =>
    write(sprintWrites.complete, async () => {
      sprints.upsert(await source.completeSprint(number, moveTo ?? 'backlog'))
      await reread()
      await sprints.refresh()
    })

  const deleteSprint = ({ number, moveTo }: SprintEnd) =>
    write(sprintWrites.delete, async () => {
      // A delete never offers a new sprint.
      const to = moveTo === null || typeof moveTo === 'object' ? undefined : String(moveTo)
      await source.deleteSprint(number, to)
      sprints.forget(number)
      await reread()
      await sprints.refresh()
    })

  const sprintBusy = computed(
    () =>
      (Object.keys(sprintWrites) as (keyof typeof sprintWrites)[]).find(
        (k) => sprintWrites[k].busy.value,
      ) ?? null,
  )

  // Columns follow the statuses; ones that stay keep their issues.
  function setBoard(next: Wire['Board']) {
    const before = board.value ? idsOf(board.value) : []
    const ids = idsOf(next)
    const removed = columns.value.filter(
      (c) => !before.includes(c.status) && !ids.includes(c.status),
    )
    columns.value = [...ids.map((id) => column(id) ?? emptyColumn(id)), ...removed]
    board.value = next
  }

  // The server names no field, so a refusal of a one-field edit belongs to that field.
  const refused = ref<'title' | 'description' | null>(null)

  const editBoard = (change: BoardEdit) =>
    write(edit, async () => {
      refused.value = null
      try {
        setBoard(await source.edit(change))
      } catch (e) {
        const [field, ...others] = Object.keys(change) as (keyof BoardEdit)[]
        if (e instanceof ApiError && e.code === 'invalid_request' && !others.length)
          refused.value = field ?? null
        throw e
      }
    })

  const editError = (field: typeof refused.value) =>
    computed(() => (refused.value === field ? edit.error.value : ''))

  return {
    board,
    columns,
    recorded,
    past,
    busy,
    error: page.error,
    missing: page.missing,
    sprint: filter,
    sprints: sprints.list,
    sprintsError: sprints.error,
    refreshSprints: sprints.refresh,
    sprintBusy,
    errors: {
      addToSprint: joining.error,
      removeFromSprint: leaving.error,
      sprintCreate: sprintWrites.create.error,
      sprintEdit: sprintWrites.edit.error,
      sprintStart: sprintWrites.start.error,
      sprintComplete: sprintWrites.complete.error,
      sprintDelete: sprintWrites.delete.error,
      add: add.error,
      move: move.error,
      remove: remove.error,
      statusAdd: statusAdd.error,
      statusRename: statusRename.error,
      statusReorder: statusReorder.error,
      statusDelete: statusDelete.error,
      statusClose: statusClose.error,
      edit: editError(null),
      title: editError('title'),
      description: editError('description'),
      delete: destroy.error,
    },
    clearErrors,
    load,
    reread,
    more,
    add: addIssue,
    move: changeStatus,
    reorder: (to: BoardReorder) => write(move, () => relocate(to)),
    remove: take,
    addToSprint: join,
    removeFromSprint: leave,
    createSprint,
    editSprint,
    startSprint,
    completeSprint,
    deleteSprint,
    addStatus: (name: string) =>
      write(statusAdd, async () => setBoard(await source.addStatus(name))),
    edit: editBoard,
    delete: () => write(destroy, () => source.delete()),
    renameStatus: (s: BoardStatus) =>
      write(statusRename, async () => setBoard(await source.updateStatus(s.id, { name: s.name }))),
    setStatusCloses: ({ id, closesAs }: { id: number; closesAs: IssueStateReason | null }) =>
      write(statusClose, async () =>
        setBoard(await source.updateStatus(id, { closes_as: closesAs })),
      ),
    reorderStatuses: (ids: number[]) =>
      write(statusReorder, async () => setBoard(await source.reorderStatuses(ids))),
    // The removed status's issues went to another column, so all are read again.
    deleteStatus: ({ id, moveTo }: { id: number; moveTo: number | null }) =>
      write(statusDelete, async () => {
        setBoard(await source.deleteStatus(id, moveTo))
        await Promise.all(columns.value.map((c) => read(c.status)))
      }),
  }
}

const toSettings = (s: Wire['BoardSettings']): BoardSettings => ({
  moveChangesState: s.move_changes_state,
  reopenRestoresStatus: s.reopen_restores_status,
})

/** An organization's board automations. */
export function useBoardSettings(source: BoardSettingsSource) {
  const settings = ref<BoardSettings>()
  const read = useAction()
  const save = useAction()

  return {
    settings,
    busy: save.busy,
    error: computed(() => save.error.value || read.error.value),
    load: () => {
      save.error.value = ''
      return read.attempt(async () => {
        settings.value = toSettings(await source.get())
      })
    },
    update: (change: Partial<BoardSettings>) =>
      save.attempt(async () => {
        read.error.value = ''
        settings.value = toSettings(
          await source.set({
            move_changes_state: change.moveChangesState,
            reopen_restores_status: change.reopenRestoresStatus,
          }),
        )
      }),
  }
}
