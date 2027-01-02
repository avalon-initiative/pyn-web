import type { Schemas } from '../api/schema'

type Wire = Schemas

/** The requests of one board. */
export interface BoardSource {
  get(): Promise<Wire['Board']>
  edit(body: Wire['UpdateBoard']): Promise<Wire['Board']>
  delete(): Promise<void>
  /** `status` is a status id or `none`; `counts` cover the whole board whatever the filter. */
  items(query: { status?: string; after?: string; limit?: number }): Promise<Wire['BoardItemPage']>
  put(repo: string, issue: number, status: number | null): Promise<Wire['BoardItem']>
  remove(repo: string, issue: number): Promise<void>
  addStatus(name: string): Promise<Wire['Board']>
  updateStatus(id: number, body: Wire['UpdateBoardStatus']): Promise<Wire['Board']>
  reorderStatuses(ids: number[]): Promise<Wire['Board']>
  deleteStatus(id: number, moveTo: number | null): Promise<Wire['Board']>
}

/** The requests of an organization's board settings. */
export interface BoardSettingsSource {
  get(): Promise<Wire['BoardSettings']>
  set(body: Wire['UpdateBoardSettings']): Promise<Wire['BoardSettings']>
}
