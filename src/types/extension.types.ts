import type { MenuItem, NavItem } from '@avalon-initiative/pyn-common-ui'
import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'

/** A top-level account-menu entry: a link (`href`) or a button that runs `onSelect`. */
export interface AccountMenuItem extends MenuItem {
  onSelect?: () => void
}

/** Build-time additions to the app; every field is optional. */
export interface PynExtension {
  /** Top-level routes; each path must sit under EXTENSION_PREFIX. */
  routes?: RouteRecordRaw[]
  /** Links listed in the account menu after People and Your organizations. */
  navItems?: NavItem[]
  /** Account-menu entries, listed after the built-in ones. */
  accountMenuItems?: AccountMenuItem[]
  /** false hides the footer's support button; the target is fixed. */
  support?: boolean
  /** Shown at `/` to signed-out visitors; without it `/` sends them to sign-in. */
  home?: Component
  /** Signed-out pages at `/<name>`; each name must be in PUBLIC_PAGE_NAMES. */
  publicPages?: Record<string, Component>
  /** Top-bar links for signed-out visitors, beside Sign in and Sign up. */
  signedOutNav?: NavItem[]
}
