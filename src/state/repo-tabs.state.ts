import type { OrgTab, RepoShellTab, RepoTab } from '@avalon-initiative/pyn-common-ui'
import { EDIT_POLICY } from './policy.state'
import { MANAGE_ROLES } from './repo-access.state'

/** Issues, shown only where the server has them, between Code and Pull requests. */
export function withIssuesTab(
  tabs: RepoShellTab[],
  issues: { supported?: boolean; open?: number; label: string; countLabel: (n: number) => string },
): RepoShellTab[] {
  if (!issues.supported) return tabs
  const tab: RepoShellTab = { section: 'issues', label: issues.label, icon: 'issue' }
  if (issues.open)
    Object.assign(tab, { count: issues.open, countLabel: issues.countLabel(issues.open) })
  const at = tabs.findIndex((t) => t.section === '') + 1
  return [...tabs.slice(0, at), tab, ...tabs.slice(at)]
}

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

type SettingsItem = { section: string; label: string; group?: string; icon?: string }

// The library's settings lists lack Webhooks; it goes before the storage and audit pages.
function addWebhooks<T extends SettingsItem>(items: T[]): (T | SettingsItem)[] {
  const at = items.findIndex((i) => ['storage', 'usage', 'audit'].includes(i.section))
  const split = at < 0 ? items.length : at
  const tab = { section: 'webhooks', label: 'Webhooks', group: 'Integrations', icon: 'link' }
  return [...items.slice(0, split), tab, ...items.slice(split)]
}

/** Repository webhooks are for those who manage roles. */
export const withRepoWebhooks = (items: RepoTab[], permissions: string[]): RepoTab[] =>
  permissions.includes(MANAGE_ROLES) ? addWebhooks(items) : items

/** Labels are managed by those who edit the policy, where the server has issues. */
export function withRepoLabels(
  items: SettingsItem[],
  permissions: string[],
  supported: boolean | undefined,
  label: string,
): SettingsItem[] {
  if (!supported || !permissions.includes(EDIT_POLICY)) return items
  const at = items.findIndex((i) => ['webhooks', 'storage', 'usage', 'audit'].includes(i.section))
  const split = at < 0 ? items.length : at
  const tab = { section: 'labels', label, group: 'Policy and branches', icon: 'tag' }
  return [...items.slice(0, split), tab, ...items.slice(split)]
}

/** `items` is the owner-only organization list, empty for everyone else. */
export const withOrgWebhooks = (items: OrgTab[]): OrgTab[] =>
  items.length ? addWebhooks(items) : items
