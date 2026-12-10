import type { RepoShellTab } from '@avalon-initiative/pyn-common-ui'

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
