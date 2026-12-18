import { useAction } from './action.state'

export type PullAction = ReturnType<typeof useAction>
/** True once the page moved to another pull request. */
export type Stale = () => boolean

/** The requests of one pull request page: a result or failure that arrives after the page moved is dropped. */
export function usePullScope() {
  let seq = 0
  const actions: PullAction[] = []

  /** An action whose error is cleared when the page moves. */
  function action() {
    const made = useAction()
    actions.push(made)
    return made
  }

  function watcher(): Stale {
    const mine = seq
    return () => mine !== seq
  }

  function forPull(on: PullAction, run: (stale: Stale) => Promise<void>) {
    const stale = watcher()
    return on.attempt(async () => {
      try {
        await run(stale)
      } catch (e) {
        if (!stale()) throw e
      }
    })
  }

  const supersede = () => void seq++
  const clearErrors = () => {
    for (const a of actions) {
      a.error.value = ''
      a.missing.value = false
    }
  }

  return { action, watcher, forPull, supersede, clearErrors }
}

export type PullScope = ReturnType<typeof usePullScope>
