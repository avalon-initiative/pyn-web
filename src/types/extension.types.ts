import type { MenuItem, NavItem, SiteFooterLink } from '@avalon-initiative/pyn-common-ui'
import type { Component } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import type { MessageTree } from './messages.types'

/** A top-level account-menu entry: a link (`href`) or a button that runs `onSelect`. */
export interface AccountMenuItem extends MenuItem {
  onSelect?: () => void
}

/** A signed-out page; `flush` drops the page column for full-width sections. */
export interface PublicPage {
  component: Component
  flush?: boolean
}

/** A top-bar link for signed-out visitors on an invite-only server, in place of Sign up. */
export interface InviteAction {
  label: string
  href: string
}

/** Texts of an extension under a name space of its own: `t('<namespace>.some.key')`, one tree per language. */
export interface ExtensionTexts {
  namespace: string
  languages: Record<string, MessageTree>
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
  home?: Component | PublicPage
  /** Signed-out pages at `/<name>`; each name must be in PUBLIC_PAGE_NAMES. */
  publicPages?: Record<string, Component | PublicPage>
  /** Top-bar links for signed-out visitors, beside Sign in and Sign up. */
  signedOutNav?: NavItem[]
  /** The signed-out footer, on every signed-out page in the shell; hides the support button. */
  footer?: Component
  /** Links added to the signed-in footer bar, after Documentation and Contact. */
  footerLinks?: SiteFooterLink[]
  /** Rendered under the top bar on every page in the shell, signed in and out. */
  banner?: Component
  /** Shown to signed-out visitors when the server takes sign-ups by invitation only. */
  inviteAction?: InviteAction
  /** Texts of the extension's own pages, read with `useExtensionT`: one name space, `en` required. */
  texts?: ExtensionTexts
}
