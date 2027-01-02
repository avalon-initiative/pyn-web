import type { SprintEnd } from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from '../api/schema'

type Wire = Schemas

/** The requests of one board. */
export interface BoardSource {
  get(): Promise<Wire['Board']>
  edit(body: Wire['UpdateBoard']): Promise<Wire['Board']>
  delete(): Promise<void>
  /** `status` is a status id or `none`; `sprint` a number, `current` or `none`, narrowing `counts` too, as `q` does. */
  items(query: {
    status?: string
    sprint?: string
    q?: string
    sort?: string
    group?: string
    after?: string
    limit?: number
  }): Promise<Wire['BoardItemPage']>
  put(repo: string, issue: number, status: number | null): Promise<Wire['BoardItem']>
  /** Puts the item behind `after`, or first; with a status it takes that too. */
  move(repo: string, issue: number, to: Wire['MoveBoardItem']): Promise<Wire['BoardItem']>
  remove(repo: string, issue: number): Promise<void>
  filterValues(key: string): Promise<Wire['BoardFilterValues']>
  addStatus(name: string): Promise<Wire['Board']>
  updateStatus(id: number, body: Wire['UpdateBoardStatus']): Promise<Wire['Board']>
  reorderStatuses(ids: number[]): Promise<Wire['Board']>
  deleteStatus(id: number, moveTo: number | null): Promise<Wire['Board']>
  views(): Promise<Wire['BoardViewList']>
  createView(body: Wire['CreateBoardView']): Promise<Wire['BoardView']>
  editView(view: number, body: Wire['UpdateBoardView']): Promise<Wire['BoardView']>
  deleteView(view: number): Promise<void>
  /** Every view's id, in the new order. */
  orderViews(views: number[]): Promise<Wire['BoardViewList']>
  sprints(): Promise<Wire['SprintList']>
  createSprint(body: Wire['CreateSprint']): Promise<Wire['Sprint']>
  editSprint(sprint: number, body: Wire['UpdateSprint']): Promise<Wire['Sprint']>
  startSprint(sprint: number): Promise<Wire['Sprint']>
  /** `moveTo` takes the open issues; `{ new }` creates that sprint and moves them into it, both or neither. */
  completeSprint(sprint: number, moveTo: NonNullable<SprintEnd['moveTo']>): Promise<Wire['Sprint']>
  deleteSprint(sprint: number, moveTo?: string): Promise<void>
  addToSprint(sprint: number, repo: string, issue: number): Promise<Wire['BoardItem']>
  removeFromSprint(sprint: number, repo: string, issue: number): Promise<void>
}

/** The requests of an organization's board settings. */
export interface BoardSettingsSource {
  get(): Promise<Wire['BoardSettings']>
  set(body: Wire['UpdateBoardSettings']): Promise<Wire['BoardSettings']>
}
