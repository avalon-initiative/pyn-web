import { computed, ref } from 'vue'
import { ApiError } from '../api/client'
import { describeError } from './error.state'
import type { Translate } from '../types/i18n.types'
import { translate } from './i18n.state'

const TYPED = /^[A-Za-z0-9 _-]+$/
const CANONICAL = /^[a-z0-9_-]{2,39}$/

/** The URL form of an owner name: trimmed, whitespace runs as "-", ASCII lowercase. */
export const canonicalName = (name: string): string =>
  name
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[A-Z]/g, (c) => c.toLowerCase())

/** The format problem with a typed owner name, or '' when it passes (reserved words are the server's call). */
export function nameProblem(name: string, t: Translate = translate): string {
  const ok = TYPED.test(name.trim()) && CANONICAL.test(canonicalName(name))
  return ok ? '' : t('errors.invalidName', { name })
}

/** The live name check for a form's `nameInput` event; blank shows nothing until submitted. */
export function useNameCheck() {
  const nameMessage = ref('')
  const nameCanonical = ref('')
  const checkName = (name: string) => {
    nameMessage.value = name.trim() ? nameProblem(name) : ''
    nameCanonical.value = name.trim() && !nameMessage.value ? canonicalName(name) : ''
  }
  return { nameMessage, nameCanonical, checkName }
}

const REPO_NAME_MAX = 100
const REPO_NAME_RULE = 'Use letters, digits, "-", "_" or ".".'

/** The server's repository name rule applied to what is typed; '' when it passes or nothing is typed. */
export function repoNameProblem(name: string): string {
  const canonical = canonicalName(name)
  if (!name) return ''
  const bad = /[^a-z0-9_.-]/u.exec(canonical)?.[0]
  if (bad) return `"${bad}" is not allowed. ${REPO_NAME_RULE}`
  if (!/^[a-z0-9]/.test(canonical)) return 'A name starts with a letter or digit.'
  if (canonical.endsWith('.')) return 'A name cannot end with ".".'
  if (canonical.length > REPO_NAME_MAX) return `A name has at most ${REPO_NAME_MAX} characters.`
  return ''
}

/** The live check of a repository name field: its message, and the preview shown only for a valid name. */
export function useRepoNameCheck() {
  const typed = ref('')
  const nameMessage = computed(() => repoNameProblem(typed.value))
  const nameCanonical = computed(() =>
    typed.value && !nameMessage.value ? canonicalName(typed.value) : '',
  )
  return { typed, nameMessage, nameCanonical }
}

/** Words `user_exists` against the canonical name that was sent; other errors as usual. */
export function describeNameError(e: unknown, name: string): string {
  if (e instanceof ApiError && e.code === 'user_exists' && name)
    return `"${name}" is already taken by a user or an organization.`
  return describeError(e)
}

/** Words `repo_exists` against the canonical name that was sent: names match ignoring case and spaces become hyphens. */
export function describeRepoNameError(e: unknown, owner: string, name: string): string {
  if (e instanceof ApiError && e.code === 'repo_exists' && name)
    return `"${owner}/${name}" already exists. Repository names are not case sensitive, and spaces count as hyphens, so "Test Repo" and "test-repo" are the same.`
  return describeError(e)
}
