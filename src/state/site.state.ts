import type { NavItem, SiteFooterColumn } from '@avalon-initiative/pyn-common-ui'
import { SUPPORT_URL } from './support.state'

export const PLATFORM_PATH = '/platform'
export const ABOUT_PATH = '/about'
export const AGENTS_HREF = `${PLATFORM_PATH}#agents`

const ORG = 'https://github.com/avalon-initiative'
const DOCS = 'https://docs.pynlab.cloud'
const SERVER_DOCS = `${DOCS}/server/latest`
const COMMUNITY = `${ORG}/.github/blob/main`

/** Project addresses the public pages link to. */
export const SITE_LINKS = {
  docs: `${DOCS}/`,
  gettingStarted: `${SERVER_DOCS}/getting-started`,
  modes: `${SERVER_DOCS}/concepts/shared-and-exclusive`,
  commands: `${SERVER_DOCS}/concepts/git-compatibility`,
  install: `${SERVER_DOCS}/deployment`,
  agents: `${SERVER_DOCS}/guides/work-with-coding-agents`,
  extension: 'https://marketplace.visualstudio.com/items?itemName=avalon-initiative.pyn',
  source: `${ORG}/pyn`,
  releases: `${ORG}/pyn/releases`,
  contact: `${COMMUNITY}/SUPPORT.md`,
  explore: '/_/explore',
} as const

/** The project's public repositories. */
export const REPOSITORIES = [
  { label: 'pyn', href: `${ORG}/pyn` },
  { label: 'pyn-web', href: `${ORG}/pyn-web` },
  { label: 'pyn-common-ui', href: `${ORG}/pyn-common-ui` },
  { label: 'pyn-extensions', href: `${ORG}/pyn-extensions` },
]

/** The community files shared by every repository. */
export const COMMUNITY_FILES = [
  { label: 'Code of conduct', href: `${COMMUNITY}/CODE_OF_CONDUCT.md` },
  { label: 'Contributing', href: `${COMMUNITY}/CONTRIBUTING.md` },
  { label: 'Security policy', href: `${COMMUNITY}/SECURITY.md` },
  { label: 'Getting help', href: SITE_LINKS.contact },
]

export const MOTTO = "Merge what can be merged, lock what shouldn't be."

/** Links the signed-out top bar always shows, ahead of a build's own. */
export const SITE_NAV: NavItem[] = [{ id: 'platform', label: 'Platform', href: PLATFORM_PATH }]

/** The public pages' footer; the support link follows the host's support setting. */
export function siteFooterColumns(support: boolean): SiteFooterColumn[] {
  return [
    {
      title: 'Product',
      links: [
        { label: 'Platform', href: PLATFORM_PATH },
        { label: 'Coding agents', href: AGENTS_HREF },
        { label: 'About', href: ABOUT_PATH },
        { label: 'Explore repositories', href: SITE_LINKS.explore },
      ],
    },
    {
      title: 'Docs',
      links: [
        { label: 'Getting started', href: SITE_LINKS.gettingStarted },
        { label: 'Shared and exclusive paths', href: SITE_LINKS.modes },
        { label: 'Familiar commands', href: SITE_LINKS.commands },
      ],
    },
    {
      title: 'Project',
      links: [
        { label: 'Source code', href: SITE_LINKS.source },
        { label: 'Releases', href: SITE_LINKS.releases },
        ...(support ? [{ label: 'Support PYN', href: SUPPORT_URL }] : []),
      ],
    },
  ]
}

/** The version line under the site footer, e.g. "web v0.3.1 · server v0.3.1". */
export function siteVersions(web: string, server?: string): string {
  const v = (s: string) => (s.startsWith('v') ? s : `v${s}`)
  return [`web ${v(web)}`, server && `server ${v(server)}`].filter(Boolean).join(' · ')
}
