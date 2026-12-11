import { formatAgo } from '@avalon-initiative/pyn-common-ui'
import type { UnmergedChange } from '../types/lock.types'

export const unmergedText = (c: UnmergedChange, now: Date): string =>
  `${c.branch} has an unmerged change to this file by ${c.author} (${formatAgo(c.at, now)}).`
