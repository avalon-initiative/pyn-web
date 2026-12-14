import type { FontSet, IconPack } from '@avalon-initiative/pyn-common-ui'

/** Deployment settings read at start: a font set id, an optional icon pack (name to SVG), the support button and whether the built-in sign-in pictures are used. */
export interface HostConfig {
  fontSet: FontSet
  iconPack: IconPack | null
  support: boolean
  builtInPictures: boolean
}
