import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'
import {
  applyTheme,
  loadTheme,
  orgPath,
  repoSlug,
  saveTheme,
} from '@avalon-initiative/pyn-common-ui'
import type { NavItem, ThemeChoice } from '@avalon-initiative/pyn-common-ui'
import type { AccountMenuItem, PublicPage } from '../types/extension.types'
import { acting, closedPath, closedToSession, isActing } from './acting.state'
import { breadcrumbs } from './breadcrumbs.state'
import { internalPath } from './links.state'
import { usePalette } from './palette.state'
import { recentItems } from './recent.state'
import { railRepos } from './repo.state'
import { sessionOrgs, sessionRepos } from './session-data.state'
import { useTopBarSearch } from './top-bar-search.state'
import { bellActions, topBarExtras, topBarOwners, useTopBar } from './top-bar.state'
import { WATCHING_PATH } from './watching.state'

/** The chrome around a page: theme, layout flags, side rail, top bar and command palette. */
export function useAppShell(opts: {
  route: RouteLocationNormalizedLoaded
  router: Router
  user: Ref<string>
  admin: Ref<boolean>
  props: { home?: PublicPage; navItems: NavItem[]; accountMenuItems: AccountMenuItem[] }
}) {
  const { route, router, user, admin, props } = opts
  const theme = ref<ThemeChoice>(loadTheme())
  applyTheme(theme.value)
  function setTheme(choice: ThemeChoice) {
    theme.value = choice
    applyTheme(choice)
    saveTheme(choice)
  }

  const trail = computed(() => breadcrumbs(route))
  const wide = computed(() => route.matched.some((r) => r.meta.wide === true))
  const onDashboard = computed(() => route.name === 'dashboard')
  const homeShown = computed(() => !!props.home && onDashboard.value && !user.value)
  const siteFooter = computed(() => route.matched.some((r) => r.meta.siteFooter === true))
  const flush = computed(() =>
    homeShown.value ? !!props.home?.flush : route.matched.some((r) => r.meta.flush === true),
  )

  const railItems: NavItem[] = [{ id: 'home', label: 'Home', href: '/' }]
  const rail = computed(() => railRepos(sessionRepos.value))
  /** What the side rail shows beside the dashboard and, on every page, in the top bar's drawer. */
  const railProps = computed(() => ({
    account: user.value,
    items: railItems,
    current: onDashboard.value ? 'home' : '',
    repos: rail.value,
    orgs: sessionOrgs.value,
  }))

  const exploreLinks = [{ id: 'explore', label: 'Explore', href: '/_/explore' }]
  const slugs = computed(() => sessionRepos.value.map(repoSlug))
  const accountHrefs = computed(() => ({
    stars: orgPath(user.value, 'stars'),
    watching: WATCHING_PATH,
  }))
  const owners = computed(() => topBarOwners(user.value, sessionOrgs.value))
  const extras = computed(() => {
    const all = topBarExtras(props.navItems, props.accountMenuItems)
    return acting.value ? all.filter((i) => i.href && !closedPath(i.href)) : all
  })
  const closed = computed(() => isActing() && closedToSession(route))
  const { locksHeld, locksExpiring, bellEntries } = useTopBar()
  const topSearch = useTopBarSearch(sessionRepos, sessionOrgs)
  const bell = bellActions((path) => router.push(path))
  const currentRepo = computed(() => {
    const owner = String(route.params.owner ?? '')
    const name = String(route.params.name ?? '')
    return owner && name && route.name !== 'not-found' ? { owner, name } : null
  })
  // A repository page names its owner, whoever views it; other pages only one of the viewer's.
  const currentOwner = computed(() => {
    const owner = String(route.params.owner ?? '')
    return currentRepo.value || owners.value.some((o) => o.name === owner) ? owner : undefined
  })

  const palette = usePalette({
    user,
    admin,
    repos: sessionRepos,
    orgs: sessionOrgs,
    recent: recentItems,
    repo: currentRepo,
    go: (path) => router.push(path),
  })
  const paletteProps = computed(() => {
    const finding = palette.finding.value
    return {
      open: palette.open.value,
      items: palette.items.value,
      loading: palette.loading.value,
      initialText: palette.text.value,
      label: finding ? 'Go to file' : 'Command palette',
      placeholder: finding
        ? 'Search files by name or path'
        : 'Search repositories, people and pages',
      emptyLabel: finding ? palette.fileError.value || 'No matching files' : undefined,
      unfiltered: true,
    }
  })
  const paletteEvents = { input: palette.input, select: palette.select, close: palette.close }

  function followLink(e: MouseEvent) {
    const path = internalPath(e, window.location.origin)
    if (path === null) return
    e.preventDefault()
    router.push(path)
  }

  return {
    theme,
    setTheme,
    trail,
    wide,
    onDashboard,
    homeShown,
    siteFooter,
    flush,
    railProps,
    exploreLinks,
    slugs,
    accountHrefs,
    owners,
    extras,
    closed,
    locksHeld,
    locksExpiring,
    bellEntries,
    topSearch,
    bell,
    currentRepo,
    currentOwner,
    palette,
    paletteProps,
    paletteEvents,
    followLink,
  }
}
