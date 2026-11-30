import type { Schemas } from '../api/schema'

export type Me = Schemas['Me']
export type FilePage = Schemas['FilePage']
export type RenewResponse = Schemas['RenewResponse']

/** A path's head revision and the commit it belongs to. */
export type FileHead = {
  revision: Schemas['Revision']['id']
  commit: Schemas['Revision']['commit']
}
