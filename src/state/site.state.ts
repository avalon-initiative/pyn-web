import type { NavItem, SiteFooterColumn } from '@avalon-initiative/pyn-common-ui'
import { SUPPORT_URL } from './support.state'

export const PLATFORM_PATH = '/platform'

const DOCS = 'https://github.com/avalon-initiative/pyn/blob/main/docs'

/** Project addresses the public pages link to. */
export const SITE_LINKS = {
  docs: `${DOCS}/README.md`,
  gettingStarted: `${DOCS}/getting-started.md`,
  modes: `${DOCS}/concepts/shared-and-exclusive.md`,
  commands: `${DOCS}/concepts/git-compatibility.md`,
  install: `${DOCS}/deployment.md`,
  source: 'https://github.com/avalon-initiative/pyn',
  releases: 'https://github.com/avalon-initiative/pyn/releases',
  explore: '/_/explore',
} as const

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
        ...(support ? [{ label: 'Support pyn', href: SUPPORT_URL }] : []),
      ],
    },
  ]
}

/** The version line under the site footer, e.g. "web v0.3.1 · server v0.3.1". */
export function siteVersions(web: string, server?: string): string {
  const v = (s: string) => (s.startsWith('v') ? s : `v${s}`)
  return [`web ${v(web)}`, server && `server ${v(server)}`].filter(Boolean).join(' · ')
}
