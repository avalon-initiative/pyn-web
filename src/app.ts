import { createApp } from 'vue'
import { createWebHistory } from 'vue-router'
import type { RouteRecordRaw, RouterHistory } from 'vue-router'
import { navItems as builtInNav, refHrefKey } from '@avalon-initiative/pyn-common-ui'
import App from './App.vue'
import { routes as builtInRoutes, makeRouter } from './router'
import { publicPage, publicPageRoutes, validateExtension } from './state/extension.state'
import type { PynExtension } from './types/extension.types'
import { addNamespace, startLanguage } from './state/i18n.state'
import { watchUserActions } from './state/operation.state'
import { refHrefFor } from './state/refs.state'

const namesOf = (rs: readonly RouteRecordRaw[]): string[] =>
  rs.flatMap((r) => [...(typeof r.name === 'string' ? [r.name] : []), ...namesOf(r.children ?? [])])

/** Builds the app with the build-time additions; call with nothing for the standard app. Throws on a colliding entry. */
export function createPynApp(ext: PynExtension = {}, history: RouterHistory = createWebHistory()) {
  validateExtension(ext, {
    routeNames: new Set(namesOf(builtInRoutes)),
    navIds: new Set([...builtInNav(true).map((i) => i.id), 'webhooks', 'people', 'my-locks']),
  })
  if (ext.texts) addNamespace(ext.texts.namespace, ext.texts.languages)
  startLanguage()
  watchUserActions()
  const router = makeRouter(history, [...publicPageRoutes(ext.publicPages), ...(ext.routes ?? [])])
  const app = createApp(App, {
    navItems: ext.navItems ?? [],
    accountMenuItems: ext.accountMenuItems ?? [],
    support: ext.support !== false,
    home: ext.home && publicPage(ext.home),
    signedOutNav: ext.signedOutNav ?? [],
    footer: ext.footer,
    footerLinks: ext.footerLinks ?? [],
    banner: ext.banner,
    inviteAction: ext.inviteAction,
  }).use(router)
  app.provide(refHrefKey, refHrefFor(router))
  return app
}
