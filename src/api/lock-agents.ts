import { call } from './http'

type WireAgent = { id: string; name: string }

/** `T` with every lock's `agent` object read as the agent's name, the form the library takes. */
export type AgentNamed<T> = T extends (infer U)[]
  ? AgentNamed<U>[]
  : T extends object
    ? { [K in keyof T]: K extends 'agent' ? Exclude<T[K], WireAgent> | string : AgentNamed<T[K]> }
    : T

/** Replaces each `agent: {id, name}` in a lock-bearing response with its name. */
export function agentNames<T>(value: T): AgentNamed<T> {
  if (Array.isArray(value)) return value.map(agentNames) as AgentNamed<T>
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k,
        k === 'agent' && v && typeof v === 'object' ? (v as WireAgent).name : agentNames(v),
      ]),
    ) as AgentNamed<T>
  }
  return value as AgentNamed<T>
}

/** `call` for a response that carries locks. */
export const callNamed = async <T>(request: Promise<{ data?: T }>): Promise<AgentNamed<T>> =>
  agentNames(await call<T>(request))
