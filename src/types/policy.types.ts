import type { AgentNamed } from '../api/lock-agents'
import type { Schemas } from '../api/schema'

export type CheckinBody = Schemas['CheckinRequest']
export type CheckinResult = AgentNamed<Schemas['Revision']>
export type PolicyPreview = AgentNamed<Schemas['PolicyPreview']>
