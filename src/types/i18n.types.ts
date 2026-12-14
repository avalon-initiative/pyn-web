import type en from '../locales/en.json'

export type Messages = typeof en

type Paths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Paths<T[K], `${Prefix}${K}.`>
}[keyof T & string]

/** Every key of the app's own messages, such as `errors.repoNotFound`; a wrong one does not compile. */
export type MessageKey = Paths<Messages>

/** A tree of messages: a text, or a group of them. */
export interface MessageTree {
  [key: string]: string | MessageTree
}

export type Named = Record<string, unknown>

/** Translates one key; a number picks the plural form and fills `{count}`. */
export interface Translate {
  (key: MessageKey, named?: Named): string
  (key: MessageKey, count: number): string
  (key: MessageKey, named: Named, count: number): string
}
