import type { MessageTree } from '../types/messages.types'

const LITERAL = /\{\s*'[^']*'\s*\}/g
const PLACEHOLDER = /\{\s*([A-Za-z_]\w*)\s*\}/g

/** Every message of a tree with its dotted key; a value that is not a text or a group throws. */
export function leaves(tree: MessageTree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([name, value]) => {
    const key = `${prefix}${name}`
    if (typeof value === 'string') return [[key, value] as [string, string]]
    if (value !== null && typeof value === 'object' && !Array.isArray(value))
      return leaves(value, `${key}.`)
    throw new Error(`"${key}" must be a text or a group of texts`)
  })
}

/** The named placeholders of a message, such as `{user}`; quoted literals like `{'|'}` are not. */
export function placeholders(message: string): string[] {
  const names = [...message.replace(LITERAL, '').matchAll(PLACEHOLDER)].map((m) => m[1])
  return [...new Set(names)]
}

/** True when the message has a plural bar outside braces. */
export const hasPluralBar = (message: string): boolean =>
  message.replace(LITERAL, '').replace(PLACEHOLDER, '').includes('|')
