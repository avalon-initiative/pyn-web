import { computed, reactive, ref } from 'vue'
import type {
  FetchedContent,
  FileCommit,
  FileEditProblem,
  LockInfo,
  Mode,
  PolicyPreview,
  PolicyProblem,
  RefKind,
} from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { describeError } from './error.state'
import type { TakenLock, UnmergedChange } from '../types/lock.types'
import type { CheckinBody } from '../types/policy.types'
import { heldByViewer } from './my-locks.state'
import { EDIT_POLICY, POLICY_PATH } from './policy.state'
import { markUnloading, takeUnloading } from './unload-release.state'

export const SYMLINK_MODE = '120000'

/** Server refusals that leave the repository readable and nothing committable. */
const READONLY_CODES = new Set(['owner_frozen', 'repo_read_only', 'repo_disabled'])
const NAME_CODES = new Set(['invalid_branch_name', 'branch_exists'])

// Lock work of edits already left, by file; the next edit of that file waits for it.
const settling = new Map<string, Promise<unknown>>()

/** The file as opened: what a commit is based on. */
export interface EditBase {
  /** Null for a shared file, which `commit` names. */
  revision: number | null
  commit?: string | null
  fileMode: CheckinBody['file_mode']
  mode: Mode
}

export interface FileEditDeps {
  /** The path as the branch lists it now; `file` is null when there is none. */
  find: () => Promise<{ kind?: RefKind; folder?: boolean; file: EditBase | null }>
  read: (file: EditBase) => Promise<FetchedContent>
  lockOn: () => Promise<LockInfo | null>
  checkout: (baseCommit?: string | null) => Promise<TakenLock>
  takeOver: (baseCommit: string | null) => Promise<TakenLock>
  release: () => Promise<unknown>
  releaseOnUnload: () => Promise<unknown>
  upload: (text: string) => Promise<string>
  checkin: (body: CheckinBody) => Promise<unknown>
  createBranch: (name: string, start?: string) => Promise<unknown>
  deleteBranch: (name: string) => Promise<unknown>
  createPull: (p: { title: string; body?: string; head: string; base?: string }) => Promise<number>
  preview: (text: string) => Promise<PolicyPreview>
  requiredApprovals: () => Promise<number>
}

export interface FileEditContext {
  /** `owner/name`, which with the path identifies the lock. */
  repo: string
  path: string
  /** The branch the address names; undefined is the default branch. */
  branch?: string
  defaultBranch: () => string
  permissions: () => string[]
  frozen: () => boolean
  /** An administrator's reason for restricting the repository, if any. */
  restriction: () => string | undefined
  me: () => string
  now: () => Date
}

export type CommitOutcome =
  { kind: 'direct' } | { kind: 'pull'; number: number } | { kind: 'new-pull'; head: string }

/** What a check-in says it replaces; a server that predates `base_commit` reads only `base_revision`. */
function baseOf({ revision, commit, mode }: EditBase) {
  return {
    ...(revision != null ? { base_revision: revision } : {}),
    ...(commit && (mode === 'shared' || revision == null) ? { base_commit: commit } : {}),
  }
}

/** The file's text with its BOM and line endings, or null when it cannot be edited as text. */
export function editableText({ bytes, truncated }: FetchedContent): string | null {
  if (truncated || bytes.includes(0)) return null
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    return null
  }
}

/** One edit of one path on one branch. `close` gives back the lock if this edit took it. */
export function useFileEdit(deps: FileEditDeps, ctx: FileEditContext) {
  const policy = ctx.path === POLICY_PATH
  const text = ref('')
  const saved = ref('')
  const base = ref<EditBase | null>(null)
  const kind = ref<RefKind>()
  const loading = ref(true)
  const loadError = ref('')
  const busy = ref(false)
  const locking = ref(false)
  const lock = ref<LockInfo | null>(null)
  // Other branches the server named when this edit took the lock.
  const unmerged = ref<UnmergedChange[]>([])
  const refused = ref('')
  const reviewRequired = ref(false)
  const branchError = ref('')
  const problem = ref<FileEditProblem | null>(null)
  const problems = ref<PolicyProblem[]>([])
  const policyPreview = ref<PolicyPreview | null>(null)
  const previewLoading = ref(false)
  const previewError = ref('')
  // A branch this edit created that holds no commit yet.
  const orphan = ref('')
  const lockKey = `${ctx.repo}/${ctx.path}`
  let took = false
  let closed = false
  let unloaded = false
  let checkingOut = false
  let checkingIn = false
  let taking: Promise<unknown> | undefined
  let committing: Promise<unknown> | undefined
  let previewSeq = 0

  const branchName = computed(() => ctx.branch ?? ctx.defaultBranch())
  const mode = computed(() => base.value?.mode)
  const can = (p: string) => ctx.permissions().includes(p)

  // A lock one of the person's own agents holds: not this edit's to use unless taken over.
  const agentLock = ref<LockInfo | null>(null)

  const readonlyReason = computed(() => {
    if (refused.value) return refused.value
    if (agentLock.value)
      return `Your agent ${agentLock.value.agent} holds the lock on this file. Take it over or release it to edit.`
    if (kind.value && kind.value !== 'branch')
      return 'Tags and commits are read-only. Switch to a branch to edit.'
    if (!can('checkin')) return 'You do not have permission to commit in this repository.'
    if (policy && !can(EDIT_POLICY)) return 'Editing the policy needs the edit_policy permission.'
    if (ctx.frozen()) return describeError(new ApiError(403, 'owner_frozen', ''))
    const restriction = ctx.restriction()
    if (restriction !== undefined) return `This repository is read-only: ${restriction}`
    if (mode.value === 'exclusive' && !can('lock'))
      return 'This file is exclusive and you do not have permission to lock it.'
    return undefined
  })

  const directBlocked = computed(() =>
    reviewRequired.value
      ? `Changes to ${branchName.value} need an approving review. Commit to a new branch and open a pull request.`
      : undefined,
  )

  const live = (l: LockInfo) => !l.expires_at || new Date(l.expires_at) > ctx.now()

  function dropLock() {
    lock.value = null
    unmerged.value = []
    took = false
  }

  async function release() {
    if (!took) return
    took = false
    try {
      await deps.release()
      lock.value = null
      unmerged.value = []
    } catch {
      // The lease runs out on its own.
    }
  }

  function refuse(e: unknown): boolean {
    if (!(e instanceof ApiError && READONLY_CODES.has(e.code))) return false
    refused.value = describeError(e)
    return true
  }

  const failed = (e: unknown): FileEditProblem => ({ kind: 'error', message: describeError(e) })

  function takeLock(): Promise<void> {
    const file = base.value
    if (file?.mode !== 'exclusive' || locking.value || readonlyReason.value || closed)
      return Promise.resolve()
    const run = take(file)
    taking = run
    return run
  }

  async function take(file: EditBase) {
    locking.value = true
    problem.value = null
    try {
      await settling.get(lockKey)
      if (takeUnloading(lockKey)) await deps.release().catch(() => {})
      if (closed) return
      const held = await deps.lockOn()
      if (closed) return
      if (held && live(held)) {
        if (held.agent && held.owner === ctx.me()) {
          agentLock.value = held
          took = false
          unmerged.value = []
          return
        }
        // Mine already, or someone else's: neither is this edit's to release.
        if (!heldByViewer(held, ctx.me())) {
          took = false
          unmerged.value = []
        }
        lock.value = held
        return
      }
      checkingOut = true
      const taken = await deps.checkout(file.commit)
      lock.value = taken
      unmerged.value = taken.unmerged_changes ?? []
      took = true
    } catch (e) {
      if (refuse(e)) return
      if (e instanceof ApiError && e.code === 'stale_base') problem.value = { kind: 'stale_base' }
      else if (e instanceof ApiError && e.code === 'lock_held') {
        dropLock()
        lock.value = await deps.lockOn().catch(() => null)
        if (!lock.value) problem.value = failed(e)
      } else problem.value = failed(e)
    } finally {
      checkingOut = false
      locking.value = false
    }
  }

  async function takeFromAgent() {
    const commit = base.value?.commit ?? null
    locking.value = true
    problem.value = null
    try {
      const taken = await deps.takeOver(commit)
      agentLock.value = null
      lock.value = taken
      unmerged.value = taken.unmerged_changes ?? []
      took = true
    } catch (e) {
      if (!refuse(e)) problem.value = failed(e)
    } finally {
      locking.value = false
    }
  }

  async function releaseAgentLock() {
    try {
      await deps.release()
      agentLock.value = null
    } catch (e) {
      problem.value = failed(e)
      return
    }
    await takeLock()
  }

  async function loadRule() {
    if (can('manage_roles') || branchName.value !== ctx.defaultBranch()) return
    try {
      if ((await deps.requiredApprovals()) > 0) reviewRequired.value = true
    } catch {
      // The check-in still answers review_required.
    }
  }

  /** Reads the file again, dropping edits, and takes the lock an exclusive file needs. */
  async function open() {
    loading.value = true
    loadError.value = ''
    problem.value = null
    problems.value = []
    policyPreview.value = null
    previewError.value = ''
    try {
      const found = await deps.find()
      const file = found.file
      kind.value = found.kind
      if (!file && (!policy || found.folder)) {
        loadError.value = 'There is no file at this path on this branch.'
        return
      }
      if (file?.fileMode === SYMLINK_MODE) {
        loadError.value = 'A symbolic link cannot be edited in the browser.'
        return
      }
      let body = ''
      if (file) {
        const content = await deps.read(file)
        const decoded = editableText(content)
        if (decoded === null) {
          loadError.value = content.truncated
            ? 'This file is too large to edit in the browser.'
            : 'This file is not text, so it cannot be edited in the browser.'
          return
        }
        body = decoded
      }
      base.value = file
      saved.value = body
      text.value = body
    } catch (e) {
      loadError.value = describeError(e)
    } finally {
      loading.value = false
    }
    if (loadError.value || closed) return
    await Promise.all([loadRule(), takeLock()])
  }

  async function preview(proposed: string) {
    const mine = ++previewSeq
    policyPreview.value = null
    previewError.value = ''
    problem.value = null
    problems.value = []
    previewLoading.value = true
    try {
      const next = await deps.preview(proposed)
      if (mine === previewSeq) policyPreview.value = next
    } catch (e) {
      if (mine !== previewSeq) return
      if (e instanceof ApiError && e.code === 'invalid_rules') {
        problem.value = { kind: 'invalid_rules', message: e.message }
        problems.value = [{ message: e.message }]
      } else previewError.value = describeError(e)
    } finally {
      if (mine === previewSeq) previewLoading.value = false
    }
  }

  async function checkinRefused(e: unknown) {
    const code = e instanceof ApiError ? e.code : ''
    if (refuse(e)) problem.value = failed(e)
    else if (code === 'stale_base') problem.value = { kind: 'stale_base' }
    else if (code === 'review_required') {
      reviewRequired.value = true
      problem.value = { kind: 'review_required' }
    } else if (code === 'invalid_rules') {
      const message = describeError(e)
      problem.value = { kind: 'invalid_rules', message }
      problems.value = [{ message }]
    } else {
      problem.value = failed(e)
      if (code === 'lock_required') dropLock()
      if (code === 'lock_held') {
        dropLock()
        lock.value = await deps.lockOn().catch(() => null)
      }
    }
  }

  async function removeOrphan() {
    if (!orphan.value) return
    try {
      await deps.deleteBranch(orphan.value)
      orphan.value = ''
    } catch {
      // Kept for the next attempt under the same name.
    }
  }

  // False when the server refuses the name or the branch cannot be made.
  async function startBranch(name: string): Promise<boolean> {
    if (orphan.value === name) return true
    await removeOrphan()
    try {
      await deps.createBranch(name, base.value?.commit ?? (branchName.value || undefined))
    } catch (e) {
      if (e instanceof ApiError && NAME_CODES.has(e.code)) branchError.value = describeError(e)
      else await checkinRefused(e)
      return false
    }
    orphan.value = name
    return true
  }

  /** Null when nothing was committed. */
  function commit(c: FileCommit): Promise<CommitOutcome | null> {
    if (busy.value || readonlyReason.value || loadError.value) return Promise.resolve(null)
    const run = send(c)
    committing = run
    return run
  }

  async function send(c: FileCommit): Promise<CommitOutcome | null> {
    const head = c.target === 'branch' ? c.branch : undefined
    busy.value = true
    problem.value = null
    problems.value = []
    branchError.value = ''
    try {
      let content: string
      try {
        content = await deps.upload(c.text)
      } catch (e) {
        await checkinRefused(e)
        return null
      }
      if (head && !(await startBranch(head))) return null
      const file = base.value
      const on = head ?? ctx.branch
      try {
        checkingIn = true
        await deps.checkin({
          path: ctx.path,
          content,
          message: c.fullMessage,
          ...(file ? { ...baseOf(file), file_mode: file.fileMode } : {}),
          ...(on ? { branch: on } : {}),
        })
      } catch (e) {
        // Only a refusal proves the branch is still empty.
        if (head && e instanceof ApiError) await removeOrphan()
        await checkinRefused(e)
        return null
      } finally {
        checkingIn = false
      }
      // The check-in consumed the lock.
      dropLock()
      orphan.value = ''
      saved.value = c.text
      text.value = c.text
      if (!head) return { kind: 'direct' }
      try {
        const number = await deps.createPull({
          title: c.message,
          body: c.description || undefined,
          head,
          base: ctx.branch,
        })
        return { kind: 'pull', number }
      } catch {
        return { kind: 'new-pull', head }
      }
    } finally {
      busy.value = false
    }
  }

  /** Releases once the lock requests and commit in flight have settled. */
  function close(): Promise<unknown> {
    closed = true
    const done = Promise.allSettled([settling.get(lockKey), taking, committing]).then(release)
    settling.set(lockKey, done)
    void done.finally(() => settling.get(lockKey) === done && settling.delete(lockKey))
    return done
  }

  /** The page is unloading, so nothing can be awaited. A check-in in flight keeps its lock. */
  function pageHidden() {
    if (!(took || checkingOut) || checkingIn) return
    took = false
    unloaded = true
    lock.value = null
    unmerged.value = []
    markUnloading(lockKey)
    void deps.releaseOnUnload().catch(() => {})
  }

  /** The page came back from the back/forward cache without its lock. */
  function pageShown() {
    if (!unloaded) return
    unloaded = false
    void takeLock()
  }

  return reactive({
    path: ctx.path,
    branch: ctx.branch,
    branchName,
    text,
    saved,
    dirty: computed(() => text.value !== saved.value),
    loading,
    loadError,
    busy,
    locking,
    lock,
    unmerged,
    mode,
    readonlyReason,
    directBlocked,
    branchError,
    problem,
    problems,
    policyPreview,
    previewLoading,
    previewError,
    orphan,
    open,
    takeLock,
    agentLock,
    takeFromAgent,
    releaseAgentLock,
    preview,
    commit,
    close,
    pageHidden,
    pageShown,
    discard: () => void (text.value = saved.value),
    dismiss: () => void (problem.value = null),
  })
}
