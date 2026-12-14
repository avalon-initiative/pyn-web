/** A tree of messages: a text, or a group of them. */
export interface MessageTree {
  [key: string]: string | MessageTree
}

/** A translate function for any key, as an app that composes this one has it. */
export type TextFn = (key: string, named?: Record<string, unknown>) => string
