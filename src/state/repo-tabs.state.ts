import type { RepoShellTab, RepoTab } from '@avalon-initiative/pyn-common-ui'
import { MANAGE_ROLES } from './repo-access.state'

/** Adds Pull requests after Code and Branches before History; both need only read access. */
export function withRepoTabs(tabs: RepoShellTab[]): RepoShellTab[] {
  const out: RepoShellTab[] = []
  for (const tab of tabs) {
    if (tab.section === 'history') out.push({ section: 'branches', label: 'Branches' })
    out.push(tab)
    if (tab.section === '')
      out.push({ section: 'pulls', label: 'Pull requests', icon: 'pull-request' })
  }
  return out
}

/** Adds Webhooks, for those who manage roles, before the storage and audit pages. */
export function withRepoWebhooks(items: RepoTab[], permissions: string[]): RepoTab[] {
  if (!permissions.includes(MANAGE_ROLES)) return items
  const at = items.findIndex((i) => i.section === 'storage' || i.section === 'audit')
  const tab = { section: 'webhooks', label: 'Webhooks', group: 'Integrations', icon: 'link' }
  const split = at < 0 ? items.length : at
  return [...items.slice(0, split), tab, ...items.slice(split)]
}
