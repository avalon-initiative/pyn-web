<script setup lang="ts">
import { computed, inject, onMounted, provide, ref, watch } from 'vue'
import type { Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  completeSetup,
  fetchRegistration,
  fetchSignInOptions,
  fetchSetupStatus,
  register,
  resendVerification,
  restoreSession,
  signIn,
  signOut,
  beginPasskeySignIn,
  finishPasskeySignIn,
} from './api/auth'
import {
  beginPasskeyVerify,
  fetchTwoFactor,
  finishPasskeyVerify,
  verifySecondFactor,
} from './api/two-factor'
import { fetchMe } from './api/admin'
import { fetchDeletionStatus, restoreAccount } from './api/account-deletion'
import { fetchServerBuild } from './api/server'
import { webRevision, webVersion } from './state/version.state'
import { minServerVersion, serverTooOld } from './state/server-compat.state'
import type { ServerBuild } from './types/version.types'
import { paletteKey, sessionKey } from './state/context.state'
import { freshPrompt } from './state/fresh.state'
import { SECURITY_PATH, helpHint, recoveryHint } from './state/two-factor.state'
import { ownProfile } from './state/own-profile.state'
import { ownAccessSessions } from './state/access-session.state'
import { leaveAccessSession } from './api/access-sessions'
import { accessEnded, acting, closedPath } from './state/acting.state'
import { rememberedUser } from './state/remember.state'
import { PASSWORD_RULES } from './state/password.state'
import { FORGOT_PASSWORD_PATH, isAuthPage, keepsAuthLayout } from './state/password-reset.state'
import { clearPrivateStorage, reloadAt } from './state/sign-out.state'
import { SLOW_START_MS, sessionUnknown } from './state/start.state'
import { deletedRepo } from './state/repo-deleted.state'
import { passwordChanged } from './state/password-change.state'
import { dismissSecurityNotice, securityNotice } from './state/security-notice.state'
import { selectAccountItem, signedOutBar } from './state/extension.state'
import {
  SIGNUP_PATH,
  isSignInRoute,
  PLATFORM_LINK,
  sessionRedirect,
  signInHref,
} from './state/sign-in.state'
import { linkFailureRedirect } from './state/identity-link.state'
import { useAuthPictures } from './state/sign-in-pictures.state'
import { hostSupportKey, supportOptions } from './state/support.state'
import { useAppSession } from './state/app-session.state'
import { useAppShell } from './state/app-shell.state'
import { useSecondFactorPrompts } from './state/second-factor-prompts.state'
import { useSetupWizard } from './state/setup-wizard.state'
import { useSignInForm } from './state/sign-in-form.state'
import { useSignInPage } from './state/sign-in-page.state'
import { useT } from './state/i18n.state'
import { SITE_LINKS } from './state/site.state'
import SiteFooterView from './views/SiteFooterView.vue'
import StartView from './views/StartView.vue'
import NavRailView from './views/NavRailView.vue'
import NavSidebarView from './views/NavSidebarView.vue'
import { useAppNav } from './state/app-nav.state'
import { useNavCollapsed } from './state/nav-collapsed.state'
import type { AccountMenuItem, InviteAction, PublicPage } from './types/extension.types'
import {
  PynAuthLayout,
  PynAccessSessionBanner,
  PynAccessSessionEnded,
  PynActingAsBanner,
  PynAccountPendingDeletion,
  PynCommandPalette,
  PynDialog,
  PynShell,
  PynSideRail,
  PynShortcutsHelp,
  PynSupportDialog,
  PynSecondFactor,
  PynSignIn,
  PynTopBar,
  PynSlimFooter,
  PynSecurityNotice,
  PynViewError,
  PynViewNotice,
  PynSetup,
  personHrefKey,
} from '@avalon-initiative/pyn-common-ui'
import { profileHref } from './state/links.state'
import type { NavItem, SiteFooterLink } from '@avalon-initiative/pyn-common-ui'

const props = withDefaults(
  defineProps<{
    navItems?: NavItem[]
    accountMenuItems?: AccountMenuItem[]
    support?: boolean
    home?: PublicPage
    signedOutNav?: NavItem[]
    footer?: Component
    footerLinks?: SiteFooterLink[]
    banner?: Component
    inviteAction?: InviteAction
  }>(),
  {
    signedOutNav: () => [],
    navItems: () => [],
    footerLinks: () => [],
    accountMenuItems: () => [],
    support: true,
  },
)
const { t } = useT()
const showSupport = props.support && inject(hostSupportKey, true)
const supportOpen = ref(false)
const router = useRouter()
const route = useRoute()
// A build with its own contact page takes the Contact link.
const contactHref = router.hasRoute('page-contact') ? '/contact' : SITE_LINKS.contact
const barLinks = computed(() =>
  acting.value ? props.footerLinks.filter((l) => !closedPath(l.href)) : props.footerLinks,
)
// Under the form on the signed-out pages.
const authLinks = computed(() => [
  { label: t('app.documentation'), href: SITE_LINKS.docs },
  ...props.footerLinks,
])
const user = ref('')
const admin = ref(false)
const serverBuild = ref<ServerBuild | null>(null)
const serverOutdated = computed(() => serverTooOld(serverBuild.value?.version))
const outdatedNote = computed(() =>
  t('app.outdated.body', {
    minimum: minServerVersion,
    version: serverBuild.value?.version ?? '',
  }),
)
const STAY_SIGNED_IN = true
const callbackError = new URLSearchParams(window.location.search).get('error') ?? ''
const ready = ref(false)
const accessMode = ref<string>()
const slowStart = ref(false)
const unreachable = ref(false)
const reloadPage = () => reloadAt(window.location.href)

const {
  theme,
  setTheme,
  trail,
  wide,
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
} = useAppShell({ route, router, user, admin, props })

const form = useSignInForm()
const { busy, error, notice, challenge, setupUsername, nameMessage, nameCanonical, checkName } =
  form

const {
  deletion,
  recoveryDays,
  leaving,
  signOutError,
  expire,
  beginSession,
  signedIn,
  restore,
  forget,
  leave,
  leaveAccess,
} = useAppSession({
  api: { fetchMe, fetchDeletionStatus, restoreAccount, leaveAccessSession, signOut },
  router,
  user,
  admin,
  form,
})

const {
  remember,
  staySignedIn,
  registration,
  signInOptions,
  resent,
  sessionView,
  shownSignedOut,
  signInPage,
  inviteCode,
  signInMain,
  signUpView,
  passkeysOffered,
  secondFactorMethods,
  syncView,
  loadOptions,
  submitSignIn,
  submitChallenge,
  signInWithPasskey,
  join,
  resend,
  dismissNotice,
} = useSignInPage({
  api: {
    beginPasskeySignIn,
    fetchRegistration,
    fetchSignInOptions,
    finishPasskeySignIn,
    register,
    resendVerification,
    signIn,
  },
  route,
  router,
  form,
  user,
  ready,
  accessMode,
  home: !!props.home,
  signedIn,
})
const signedOutTop = computed(() =>
  signedOutBar(registration.value?.registration, signInHref(route.fullPath, SIGNUP_PATH), props),
)

const { setup, setupDone, finishSetup, leaveSetup } = useSetupWizard({
  api: { completeSetup },
  router,
  form,
  loadOptions,
})

const { freshMethods, freshPasskeys, submitFresh, freshWithPasskey, cancelFresh } =
  useSecondFactorPrompts({
    api: { beginPasskeyVerify, fetchTwoFactor, finishPasskeyVerify, verifySecondFactor },
    route,
    router,
    form,
  })

const collapsed = useNavCollapsed()
const { nav, search: searchNav } = useAppNav({
  route,
  user,
  admin,
  hasProvider: () => !!signInOptions.value?.external,
  publicHome: !!props.home,
})
provide(personHrefKey, profileHref)
provide(paletteKey, { show: palette.show, showFiles: palette.showFiles })
provide(sessionKey, {
  requestSignIn: () => router.push(signInHref(route.fullPath)),
  user,
  admin,
  expire,
  signedOut: forget,
  recoveryDays,
  scheduled: (status) => (deletion.value = status),
})

async function start() {
  // The sign-in options only matter without a session, so a signed-in page does not wait for them.
  const options = loadOptions()
  const [status, { session, failure }] = await Promise.all([
    fetchSetupStatus().catch(() => null),
    // Undefined when the server could not say; only a plain "signed out" clears what was kept.
    restoreSession().then(
      (session) => ({ session, failure: undefined }),
      (failure: unknown) => ({ session: undefined, failure }),
    ),
  ])
  if (status && !status.initialised) setup.value = status
  accessMode.value = status?.access_mode
  if (failure && !setup.value && !accessEnded.value && sessionUnknown(failure)) {
    // Not `ready`: a signed-in person must not be shown the signed-out page.
    unreachable.value = true
    return
  }
  // Until the first navigation ends the address reads as "/", which a signed-out visitor is sent away from.
  await router.isReady()
  if (session === null) clearPrivateStorage()
  if (session) {
    await beginSession(session)
    // Before `ready`, which would send a signed-in person from the sign-in page to home.
    const failed = linkFailureRedirect(route)
    if (failed) await router.replace(failed)
  } else await options
  ready.value = true
}

onMounted(() => {
  void fetchServerBuild().then((b) => (serverBuild.value = b))
  const slow = setTimeout(() => (slowStart.value = true), SLOW_START_MS)
  void start()
    .catch(() => (unreachable.value = true))
    .finally(() => clearTimeout(slow))
})

const authShown = computed(
  () =>
    ready.value &&
    !accessEnded.value &&
    (!!setup.value ||
      signInPage.value ||
      keepsAuthLayout(route) ||
      (!user.value && isAuthPage(route))),
)
const { pictures: authPictures, picture: authPicture } = useAuthPictures(authShown)

watch(
  [ready, setup, sessionView, () => route.fullPath],
  () => {
    if (!ready.value || setup.value || accessEnded.value) return
    const to = sessionRedirect(route, sessionView.value)
    if (to) void router.replace(to)
  },
  { immediate: true },
)
</script>

<template>
  <!-- Delegated link navigation: Enter on a link fires click too, so no key handler is needed. -->
  <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
  <div @click="followLink">
    <main v-if="ready && accessEnded">
      <PynAccessSessionEnded
        :user="acting?.user"
        :busy="leaving.busy.value"
        :error="leaving.error.value"
        @leave="leaveAccess"
      />
    </main>
    <main v-else-if="ready && setup">
      <PynAuthLayout
        :links="authLinks"
        :version="serverBuild?.version"
        :pictures="authPictures"
        :picture="authPicture"
      >
        <PynSetup
          :server-name="setup.server_name ?? undefined"
          :public-url="setup.public_url"
          :registration="setup.registration"
          :done="setupDone"
          :busy="busy"
          :error="error"
          :name-message="nameMessage"
          suggest-second-admin
          @name-input="checkName"
          @finish="finishSetup"
          @sign-in="leaveSetup()"
          @manage-admins="leaveSetup('/_/admin/accounts')"
        />
      </PynAuthLayout>
    </main>
    <main v-else-if="ready && (keepsAuthLayout(route) || (!user && isAuthPage(route)))">
      <PynAuthLayout
        :links="authLinks"
        :version="serverBuild?.version"
        :pictures="authPictures"
        :picture="authPicture"
      >
        <RouterView />
      </PynAuthLayout>
    </main>
    <main v-else-if="signInPage" ref="signInMain">
      <PynAuthLayout
        :links="authLinks"
        :version="serverBuild?.version"
        :pictures="authPictures"
        :picture="authPicture"
      >
        <PynSecondFactor
          v-if="challenge"
          :recovery-hint="recoveryHint"
          :help-hint="helpHint"
          :methods="secondFactorMethods"
          :passkeys="passkeysOffered"
          :busy="busy"
          :error="error"
          @submit="submitChallenge"
          @passkey="signInWithPasskey"
          @cancel="((challenge = null), dismissNotice())"
        />
        <PynSignIn
          v-else
          :registration="registration?.registration ?? null"
          :external="signInOptions?.external"
          :password-sign-in="signInOptions?.password"
          :passkeys="passkeysOffered"
          :initial-view="signUpView ? 'register' : 'sign-in'"
          :info-link="PLATFORM_LINK"
          :home-href="home ? '/' : PLATFORM_LINK.href"
          :home-label="home ? undefined : t('app.platformHome')"
          :invite-link="inviteAction"
          :initial-invite="inviteCode"
          :password-hint="PASSWORD_RULES[0]"
          :forgot-password-href="signInOptions?.password_reset ? FORGOT_PASSWORD_PATH : undefined"
          :initial-username="setupUsername || rememberedUser() || undefined"
          :callback-error="callbackError"
          :email-verification="registration?.email_verification"
          :notice="notice"
          :resent="resent"
          :busy="busy"
          :error="error"
          v-model:remember="remember"
          v-model:stay-signed-in="staySignedIn"
          remember-option
          :stay-signed-in-option="STAY_SIGNED_IN"
          :name-message="nameMessage"
          :name-canonical="nameCanonical"
          @dismiss-error="error = ''"
          @name-input="checkName"
          @sign-in="submitSignIn"
          @register="join"
          @resend="resend"
          @dismiss="dismissNotice"
          @passkey="signInWithPasskey"
          @update:view="syncView"
        />
      </PynAuthLayout>
    </main>
    <PynShell
      v-else-if="ready && !user && shownSignedOut"
      :breadcrumbs="trail"
      :wide="wide"
      :flush="flush"
      :collapsed="collapsed && !!nav?.sidebar"
      :rail-when-collapsed="nav?.alone"
    >
      <template #top="{ openNav, navOpen }">
        <PynTopBar
          signed-out
          :external-menu="!!nav"
          :menu-open="navOpen"
          @menu="openNav"
          :sign-in-href="signInHref(route.fullPath)"
          :sign-up-href="signedOutTop.signUpHref"
          :extra-links="signedOutTop.links"
          :theme="theme"
          @theme="setTheme"
          @open="(slug) => router.push(`/${slug}`)"
        />
      </template>
      <template v-if="nav" #rail="{ collapsed: folded }">
        <NavRailView :nav="nav" :collapsed="folded" @expand="collapsed = false" />
      </template>
      <template v-if="nav?.sidebar" #sidebar="{ drawer }">
        <NavSidebarView :sidebar="nav.sidebar" :drawer="drawer" @collapse="collapsed = true" />
      </template>
      <template v-if="banner" #banner><component :is="banner" /></template>
      <component :is="home.component" v-if="home && homeShown" />
      <RouterView v-else />
      <PynCommandPalette v-bind="paletteProps" v-on="paletteEvents" />
      <template v-if="footer || siteFooter" #footer>
        <component :is="footer" v-if="footer" />
        <SiteFooterView v-else :server-version="serverBuild?.version" :support="showSupport" />
      </template>
    </PynShell>
    <main v-else-if="user && deletion?.pending && deletion.purge_at">
      <PynAccountPendingDeletion
        :deadline="deletion.purge_at"
        :user="user"
        :busy="busy"
        :error="error"
        @restore="restore"
      />
    </main>
    <template v-else-if="user && !isSignInRoute(route)">
      <PynShell
        :breadcrumbs="trail"
        :wide="wide"
        :flush="flush"
        :collapsed="collapsed && !!nav?.sidebar"
        :rail-when-collapsed="nav?.alone"
      >
        <template v-if="banner || acting" #banner>
          <PynActingAsBanner
            v-if="acting"
            :user="acting.user"
            :session="acting.session"
            :busy="leaving.busy.value"
            :error="leaving.error.value"
            @end="leaveAccess"
            @expired="accessEnded = true"
          />
          <component :is="banner" v-if="banner" />
        </template>
        <template v-if="nav" #rail="{ collapsed: folded }">
          <NavRailView :nav="nav" :collapsed="folded" @expand="collapsed = false" />
        </template>
        <template v-if="nav?.sidebar" #sidebar="{ drawer }">
          <NavSidebarView
            :sidebar="nav.sidebar"
            :drawer="drawer"
            @collapse="collapsed = true"
            @search="searchNav"
          />
        </template>
        <template #top="{ openNav, navOpen }">
          <PynTopBar
            :external-menu="!!nav"
            :menu-open="navOpen"
            @menu="openNav"
            :user="user"
            :display-name="ownProfile.display_name"
            :avatar-url="ownProfile.avatar_url"
            :hrefs="accountHrefs"
            :repos="slugs"
            :theme="theme"
            :admin="admin"
            :hide-settings="!!acting"
            :extra-account="extras"
            :extra-links="exploreLinks"
            :owners="owners"
            :current-owner="currentOwner"
            :repo="currentRepo?.name"
            :locks-held="locksHeld"
            :locks-expiring="locksExpiring"
            :notification-entries="bellEntries"
            :search-results="topSearch.results.value"
            :search-busy="topSearch.busy.value"
            @dismiss-notification="bell.dismiss"
            @accept-notification="bell.accept"
            @decline-notification="bell.decline"
            @account="(id) => selectAccountItem(extras, id)"
            @open="(slug) => router.push(`/${slug}`)"
            @input="topSearch.input"
            @search="palette.show"
            @shortcuts="palette.showHelp"
            @theme="setTheme"
            @sign-out="leave"
          >
            <template v-if="!nav" #drawer>
              <PynSideRail v-bind="railProps" hide-account />
            </template>
          </PynTopBar>
        </template>
        <PynViewError v-if="signOutError" dismissible persistent @dismiss="signOutError = ''">
          {{ signOutError }}
        </PynViewError>
        <PynSecurityNotice
          v-if="securityNotice && route.path !== SECURITY_PATH"
          v-bind="securityNotice"
          @dismiss="dismissSecurityNotice"
        />
        <PynViewNotice v-if="serverOutdated" tone="warning" :title="t('app.outdated.title')">
          {{ outdatedNote }}
        </PynViewNotice>
        <PynAccessSessionBanner :sessions="ownAccessSessions" />
        <PynViewNotice v-if="deletedRepo" tone="success" dismissible @dismiss="deletedRepo = ''">
          {{ t('app.deletedRepo', { repo: deletedRepo }) }}
        </PynViewNotice>
        <PynViewNotice
          v-if="passwordChanged"
          tone="success"
          dismissible
          @dismiss="passwordChanged = false"
        >
          {{ t('app.passwordChanged') }}
        </PynViewNotice>
        <PynViewNotice v-if="closed" tone="info" :title="t('app.closed.title')">
          {{ t('app.closed.body') }}
        </PynViewNotice>
        <RouterView v-else />
        <!-- Over the page, which stays mounted: the repeated action writes its result there. -->
        <PynDialog :open="!!freshPrompt" :title="t('app.confirmIdentity')" @close="cancelFresh">
          <PynSecondFactor
            compact
            :recovery-hint="recoveryHint"
            :help-hint="helpHint"
            :methods="freshMethods"
            :passkeys="freshPasskeys"
            :busy="busy"
            :error="error"
            @submit="submitFresh"
            @passkey="freshWithPasskey"
            @cancel="cancelFresh"
          />
        </PynDialog>
        <PynCommandPalette v-bind="paletteProps" v-on="paletteEvents" />
        <PynShortcutsHelp
          :open="palette.helpOpen.value"
          :groups="palette.help.value"
          :label="t('app.shortcuts')"
          @close="palette.helpOpen.value = false"
        />
        <PynSupportDialog
          v-if="showSupport"
          :open="supportOpen"
          :options="supportOptions"
          @close="supportOpen = false"
        />
        <template v-if="!currentRepo" #footer>
          <PynSlimFooter
            :docs-href="SITE_LINKS.docs"
            :contact-href="contactHref"
            :links="barLinks"
            :web-version="webVersion"
            :web-revision="webRevision"
            :server-version="serverBuild?.version"
            :server-revision="serverBuild?.revision"
            :support-button="showSupport && !footer ? {} : null"
            @support="supportOpen = true"
          />
        </template>
      </PynShell>
    </template>
    <PynShell v-else-if="!ready">
      <StartView :slow="slowStart" :unreachable="unreachable" @retry="reloadPage" />
    </PynShell>
  </div>
</template>
