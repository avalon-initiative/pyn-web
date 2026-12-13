import type { AgentNamed } from '../api/lock-agents'
import type { Schemas } from '../api/schema'

export type Me = Schemas['Me']
export type FilePage = Schemas['FilePage']
export type RenewResponse = Schemas['RenewResponse']
export type UnmergedChange = Schemas['UnmergedChange']
/** The lock a request granted, with the other branches that change the path. */
export type TakenLock = AgentNamed<Schemas['Lock']>
