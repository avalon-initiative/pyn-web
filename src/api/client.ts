import type { SecondFactorMethod } from '@avalon-initiative/pyn-common-ui'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
    readonly blockers?: { repos: string[]; orgs: string[] },
    readonly pullRequest?: number,
    readonly methods?: SecondFactorMethod[],
    readonly requestId?: string,
  ) {
    super(message)
  }
}
