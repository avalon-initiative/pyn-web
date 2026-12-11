import type { BranchOption, BranchSummary, LockInfo } from '@avalon-initiative/pyn-common-ui'

/** Distinct named lock holders in lock order, with the viewer first as "you". */
export function lockHolders(locks: LockInfo[], me?: string): string[] {
  const names = [...new Set(locks.map((l) => l.owner).filter((o): o is string => !!o))]
  return me && names.includes(me) ? ['you', ...names.filter((n) => n !== me)] : names
}

/** The branches, newest first; ahead and behind are known only for the compared one. */
export function railBranches(
  options: BranchOption[],
  compared?: { head: string; ahead: number; behind: number; countsCapped?: boolean } | null,
): BranchSummary[] {
  return [...options]
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .map((o) => ({
      name: o.name,
      isDefault: o.isDefault,
      updatedAt: o.updatedAt,
      ...(compared && compared.head === o.name
        ? { ahead: compared.ahead, behind: compared.behind, countsCapped: compared.countsCapped }
        : {}),
    }))
}
