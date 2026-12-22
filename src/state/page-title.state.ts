import { computed, watch } from 'vue'
import type { Ref } from 'vue'
import { breadcrumbs } from './breadcrumbs.state'

type Where = Parameters<typeof breadcrumbs>[0]

const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join('/') : (v ?? ''))

// Pages with neither a trail nor a repository: the name they go by.
const OWN_NAMES: Record<string, string> = {
  platform: 'Platform',
  about: 'About',
  'verify-email': 'Verify email',
  'forgot-password': 'Reset password',
  'reset-password': 'Choose a new password',
  trouble: 'Trouble signing in',
  'not-found': 'Page not found',
}

/**
 * A page's name for the browser tab: its last crumb, its own name, or owner/repo on a
 * repository's pages. The dashboard has none.
 */
export function pageName(to: Where): string | undefined {
  const last = breadcrumbs(to).at(-1)?.label
  if (last) return last
  const own = OWN_NAMES[String(to.name ?? '')]
  if (own) return own
  const owner = text(to.params.owner)
  const repo = text(to.params.name)
  return owner && repo ? `${owner}/${repo}` : undefined
}

/** `<page> · <base>`, or the base title alone for a page without a name (the dashboard). */
export const pageTitle = (name: string | undefined, base: string) =>
  name ? `${name} · ${base}` : base

/**
 * Keeps the browser tab title on the page shown (WCAG 2.4.2). `named` replaces the page's own
 * name while it is set, as on the sign-in and sign-up pages. The base title is read once from
 * the document, so a host that changes it in index.html keeps its own.
 */
export function usePageTitle(where: () => Where, named: Ref<string | undefined>) {
  const base = document.title
  const title = computed(() => pageTitle(named.value ?? pageName(where()), base))
  watch(
    title,
    (t) => {
      document.title = t
    },
    { immediate: true },
  )
  return title
}
