import type { FontSet, IconPack } from '@avalon-initiative/pyn-common-ui'

/** Deployment settings read at start: a font set id, an optional icon pack (name to SVG) and the support button. */
export interface HostConfig {
  fontSet: FontSet
  iconPack: IconPack | null
  support: boolean
}
