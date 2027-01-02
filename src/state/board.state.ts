import { orgPath, teamPath } from '@avalon-initiative/pyn-common-ui'
import type {
  Board,
  BoardAdd,
  BoardCard,
  BoardColumnData,
  BoardEdit,
  BoardIssueRef,
  BoardMove,
  BoardSettings,
  BoardStatus,
  IssueStateReason,
  TeamInfo,
} from '@avalon-initiative/pyn-common-ui'
import { computed, ref } from 'vue'
import { ApiError } from '../api/client'
import type { Schemas } from '../api/schema'
import type { BoardSettingsSource, BoardSource } from '../types/board.types'
import { useAction } from './action.state'
import { toIssueSummary } from './issue.state'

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
})

const keyOf = (owner: string, name: string, number: number) => `${owner}/${name}#${number}`
const cardKey = (c: BoardCard) => keyOf(c.owner, c.name, c.issue.number)

const filterOf = (status: number | null) => (status === null ? 'none' : String(status))

const emptyColumn = (status: number | null): BoardColumnData => ({ status, items: [], count: 0 })

/** One board with a page of issues per column, and its writes. */
export function useBoard(source: BoardSource) {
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
  ]
  const reading = ref(false)
  const busy = computed(() => reading.value || writes.some((w) => w.busy.value))

  const column = (status: number | null) => columns.value.find((c) => c.status === status)
  const idsOf = (b: Wire['Board']) => [null, ...b.statuses.map((s) => s.id)]

  function applyCounts(counts: Wire['BoardItemPage']['counts']) {
    for (const c of counts) {
      const found = column(c.status)
      if (found) found.count = c.count
    }
  }

  async function fill(status: number | null) {
    const target = column(status)
    if (!target) return
    const got = await source.items({ status: filterOf(status) })
    target.items = got.items.map(toCard)
    target.hasMore = got.next_after !== null
    if (got.next_after) cursors.set(status, got.next_after)
    applyCounts(got.counts)
  }

  /** A column that fails says so by itself. */
  async function read(status: number | null) {
    const ok = await reader.attempt(() => fill(status))
    const target = column(status)
    if (!target) return
    target.loading = false
    target.error = ok ? undefined : reader.error.value
  }

  async function load() {
    reading.value = true
    await page.attempt(async () => {
      const got = await source.get()
      columns.value = idsOf(got).map((id) => ({ ...emptyColumn(id), loading: true }))
      board.value = got
      await Promise.all(idsOf(got).map(read))
    })
    reading.value = false
  }

  async function more(status: number | null) {
    const target = column(status)
    const after = cursors.get(status)
    if (!target?.hasMore || !after || target.loadingMore) return
    target.loadingMore = true
    const ok = await reader.attempt(async () => {
      const got = await source.items({ status: filterOf(status), after })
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
    try {
      applyCounts((await source.items({ limit: 1 })).counts)
    } catch {
      // The write itself went through.
    }
  }

  function drop(key: string) {
    for (const c of columns.value) c.items = c.items.filter((i) => cardKey(i) !== key)
  }

  // Newest issue first, as the server lists them.
  function place(card: BoardCard) {
    drop(cardKey(card))
    const target = column(card.status)
    if (!target) return
    const at = target.items.findIndex((i) => i.issue.createdAt < card.issue.createdAt)
    const items = [...target.items]
    items.splice(at < 0 ? items.length : at, 0, card)
    target.items = items
  }

  async function put(to: BoardAdd | BoardMove) {
    const item = await source.put(to.name, to.number, to.status)
    place(toCard(item))
    await recount()
  }

  const take = (issue: BoardIssueRef) =>
    write(remove, async () => {
      await source.remove(issue.name, issue.number)
      drop(keyOf(issue.owner, issue.name, issue.number))
      await recount()
    })

  // Columns follow the statuses; ones that stay keep their issues.
  function setBoard(next: Wire['Board']) {
    columns.value = idsOf(next).map((id) => column(id) ?? emptyColumn(id))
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
    busy,
    error: page.error,
    missing: page.missing,
    errors: {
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
    more,
    add: (issue: BoardAdd) => write(add, () => put(issue)),
    move: (to: BoardMove) => write(move, () => put(to)),
    remove: take,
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
