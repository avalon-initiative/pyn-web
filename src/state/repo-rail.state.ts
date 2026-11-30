import type { BranchOption, BranchSummary, LockInfo } from '@avalon-initiative/pyn-common-ui'

/** Distinct named lock holders, in the order their locks are listed; a lock without a holder adds none. */
export function lockHolders(locks: LockInfo[]): string[] {
  return [...new Set(locks.map((l) => l.owner).filter((o): o is string => !!o))]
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
