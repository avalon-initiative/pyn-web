import { createRouter, createWebHistory } from 'vue-router'
import { blobPath } from '@avalon-initiative/pyn-common-ui'
import type { RouteLocationNormalized, RouteRecordRaw, RouterHistory } from 'vue-router'
import { trackPrevious } from './state/navigation.state'
import { scrollToHash } from './state/hash.state'
import { passwordChangeGuard } from './state/password-change.state'
import { linkCheckGuard } from './state/identity-link.state'
import { POLICY_PATH } from './state/policy.state'
import AdminAccessView from './views/AdminAccessView.vue'
import AdminAnnouncementsView from './views/AdminAnnouncementsView.vue'
import AdminAccessSessionsView from './views/AdminAccessSessionsView.vue'
import AdminAuditView from './views/AdminAuditView.vue'
import AdminOwnersView from './views/AdminOwnersView.vue'
import AdminInvitationsView from './views/AdminInvitationsView.vue'
import AdminAccountsView from './views/AdminAccountsView.vue'
import AdminWebhooksView from './views/AdminWebhooksView.vue'
import AnnouncementView from './views/AnnouncementView.vue'
import AdminTwoFactorView from './views/AdminTwoFactorView.vue'
import AdminView from './views/AdminView.vue'
import AboutView from './views/AboutView.vue'
import AccountView from './views/AccountView.vue'
import InvitationsView from './views/InvitationsView.vue'
import KeysView from './views/KeysView.vue'
import IdentitiesView from './views/IdentitiesView.vue'
import TokensView from './views/TokensView.vue'
import AgentsView from './views/AgentsView.vue'
import TokenNewView from './views/TokenNewView.vue'
import AgentNewView from './views/AgentNewView.vue'
import MyLocksView from './views/MyLocksView.vue'
import MyWorkView from './views/MyWorkView.vue'
import EmailAddressesView from './views/EmailAddressesView.vue'
import ProfileSettingsView from './views/ProfileSettingsView.vue'
import UsernameView from './views/UsernameView.vue'
import DeleteAccountView from './views/DeleteAccountView.vue'
import PasswordView from './views/PasswordView.vue'
import SecurityView from './views/SecurityView.vue'
import NotFoundView from './views/NotFoundView.vue'
import NewRepoView from './views/NewRepoView.vue'
import RepoBlobView from './views/RepoBlobView.vue'
import RepoAuditView from './views/RepoAuditView.vue'
import RepoBranchesView from './views/RepoBranchesView.vue'
import RepoCommitView from './views/RepoCommitView.vue'
import RepoFilesView from './views/RepoFilesView.vue'
import RepoForkView from './views/RepoForkView.vue'
import RepoHistoryView from './views/RepoHistoryView.vue'
import RepoInsightsView from './views/RepoInsightsView.vue'
import RepoMilestonesView from './views/RepoMilestonesView.vue'
import RepoMilestoneView from './views/RepoMilestoneView.vue'
import RepoIssueNewView from './views/RepoIssueNewView.vue'
import RepoIssuesView from './views/RepoIssuesView.vue'
import RepoIssueView from './views/RepoIssueView.vue'
import RepoLabelsView from './views/RepoLabelsView.vue'
import RepoLocksView from './views/RepoLocksView.vue'
import RepoMembersView from './views/RepoMembersView.vue'
import RepoRolesView from './views/RepoRolesView.vue'
import RepoTagsView from './views/RepoTagsView.vue'
import RepoGeneralView from './views/RepoGeneralView.vue'
import RepoEditView from './views/RepoEditView.vue'
import RepoPullNewView from './views/RepoPullNewView.vue'
import RepoPullView from './views/RepoPullView.vue'
import RepoPullsView from './views/RepoPullsView.vue'
import RepoSettingsLayout from './views/RepoSettingsLayout.vue'
import RepoRulesView from './views/RepoRulesView.vue'
import RepoStorageView from './views/RepoStorageView.vue'
import VerifyEmailView from './views/VerifyEmailView.vue'
import ForgotPasswordView from './views/ForgotPasswordView.vue'
import ResetPasswordView from './views/ResetPasswordView.vue'
import TroubleSigningInView from './views/TroubleSigningInView.vue'
import NewOrgView from './views/NewOrgView.vue'
import OrgAuditView from './views/OrgAuditView.vue'
import OrgMilestonesView from './views/OrgMilestonesView.vue'
import OrgDirectoryView from './views/OrgDirectoryView.vue'
import OrgDirectoryTeamView from './views/OrgDirectoryTeamView.vue'
import OrgBoardsView from './views/OrgBoardsView.vue'
import OrgBoardView from './views/OrgBoardView.vue'
import OrgMilestoneView from './views/OrgMilestoneView.vue'
import OrgMembersView from './views/OrgMembersView.vue'
import OrgPolicyView from './views/OrgPolicyView.vue'
import OrgSettingsLayout from './views/OrgSettingsLayout.vue'
import OrgSettingsView from './views/OrgSettingsView.vue'
import OrgTeamsView from './views/OrgTeamsView.vue'
import OrgTeamView from './views/OrgTeamView.vue'
import PeopleView from './views/PeopleView.vue'
import PlatformView from './views/PlatformView.vue'
import OrgsView from './views/OrgsView.vue'
import OrgView from './views/OrgView.vue'
import OrgWebhooksView from './views/OrgWebhooksView.vue'
import OwnerUsageView from './views/OwnerUsageView.vue'
import OwnerView from './views/OwnerView.vue'
import RepoView from './views/RepoView.vue'
import RepoWebhooksView from './views/RepoWebhooksView.vue'
import ReposView from './views/ReposView.vue'
import ExploreView from './views/ExploreView.vue'
import WatchingView from './views/WatchingView.vue'
import DashboardView from './views/DashboardView.vue'
import { recentFor, recordRecent } from './state/recent.state'

const settingsRedirect =
  (section: string) => (to: Pick<RouteLocationNormalized, 'params' | 'query' | 'hash'>) => ({
    name: `settings-${section}`,
    params: to.params,
    query: to.query,
    hash: to.hash,
  })

const labelsRedirect = (to: Pick<RouteLocationNormalized, 'params' | 'query' | 'hash'>) => ({
  name: 'labels',
  params: to.params,
  query: to.query,
  hash: to.hash,
})

const policyRedirect = (to: Pick<RouteLocationNormalized, 'params' | 'query' | 'hash'>) => ({
  path: blobPath({ owner: String(to.params.owner), name: String(to.params.name) }, POLICY_PATH),
  query: to.query,
  hash: to.hash,
})

// Account pages live under "/_/" and organization pages under "/:owner/-/": neither "_" nor "-" can be a
// user, organization or repository name. The owner pattern excludes "_" so unknown "/_/..." paths reach
// the catch-all.
export const ownerParam = ':owner([^/_][^/]*|_[^/]+)'

// App.vue renders the sign-in page itself, outside the router view.
const SignInPage = { render: () => null }

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'dashboard', component: DashboardView },
  { path: '/login', name: 'login', component: SignInPage, beforeEnter: linkCheckGuard },
  { path: '/signin', redirect: (to) => ({ name: 'login', query: to.query, hash: to.hash }) },
  { path: '/signup', name: 'signup', component: SignInPage },
  { path: '/_/repos', name: 'repos', component: ReposView, meta: { crumb: 'Repositories' } },
  { path: '/_/explore', name: 'explore', component: ExploreView, meta: { public: true } },
  {
    path: '/platform',
    name: 'platform',
    component: PlatformView,
    meta: { public: true, anyAccess: true, flush: true, siteFooter: true },
  },
  {
    path: '/about',
    name: 'about',
    component: AboutView,
    meta: { public: true, anyAccess: true, flush: true, siteFooter: true },
  },
  { path: '/verify-email', name: 'verify-email', component: VerifyEmailView },
  { path: '/forgot-password', name: 'forgot-password', component: ForgotPasswordView },
  { path: '/reset-password', name: 'reset-password', component: ResetPasswordView },
  { path: '/trouble-signing-in', name: 'trouble', component: TroubleSigningInView },
  { path: '/_/people', name: 'people', component: PeopleView, meta: { public: true } },
  { path: '/_/locks', name: 'my-locks', component: MyLocksView },
  ...(['issues', 'pulls'] as const).map((kind) => ({
    path: `/_/${kind}`,
    name: `my-${kind}`,
    component: MyWorkView,
    props: { kind },
  })),
  { path: '/_/watching', name: 'watching', component: WatchingView },
  { path: '/_/announcements/:id(\\d+)', name: 'announcement', component: AnnouncementView },
  {
    path: '/_/admin',
    component: AdminView,
    children: [
      { path: '', redirect: '/_/admin/accounts' },
      { path: 'accounts', name: 'admin-accounts', component: AdminAccountsView },
      { path: 'invitations', name: 'admin-invitations', component: AdminInvitationsView },
      { path: 'access', name: 'admin-access', component: AdminAccessView },
      { path: 'two-factor', name: 'admin-two-factor', component: AdminTwoFactorView },
      {
        path: 'access-sessions',
        name: 'admin-access-sessions',
        component: AdminAccessSessionsView,
      },
      {
        path: 'announcements',
        name: 'admin-announcements',
        component: AdminAnnouncementsView,
      },
      { path: 'owners', name: 'admin-owners', component: AdminOwnersView },
      { path: 'audit', name: 'admin-audit', component: AdminAuditView },
      { path: 'webhooks', name: 'admin-webhooks', component: AdminWebhooksView },
    ],
  },
  { path: '/_/new', name: 'new-repo', component: NewRepoView },
  { path: '/_/new-org', name: 'new-org', component: NewOrgView },
  { path: '/_/orgs', name: 'orgs', component: OrgsView },
  { path: '/_/invitations', name: 'invitations', component: InvitationsView },
  {
    path: '/_/settings',
    component: AccountView,
    children: [
      { path: '', redirect: '/_/settings/profile' },
      { path: 'profile', name: 'profile-settings', component: ProfileSettingsView },
      { path: 'emails', name: 'emails', component: EmailAddressesView },
      { path: 'username', name: 'username', component: UsernameView },
      { path: 'password', name: 'password', component: PasswordView },
      { path: 'security', name: 'security', component: SecurityView },
      { path: 'keys', name: 'keys', component: KeysView },
      { path: 'tokens', name: 'tokens', component: TokensView },
      { path: 'tokens/new', name: 'token-new', component: TokenNewView },
      { path: 'agents', name: 'agents', component: AgentsView },
      { path: 'agents/new', name: 'agent-new', component: AgentNewView },
      { path: 'identities', name: 'identities', component: IdentitiesView },
      { path: 'delete', name: 'delete-account', component: DeleteAccountView },
    ],
  },
  { path: `/${ownerParam}/-`, redirect: { name: 'owner' } },
  {
    path: `/${ownerParam}`,
    component: OrgView,
    // An older server's callback address, "/sign-in", matches an owner name and lands here.
    beforeEnter: linkCheckGuard,
    children: [
      { path: '', name: 'owner', component: OwnerView, meta: { public: true } },
      {
        path: '-/repositories',
        name: 'owner-repositories',
        component: OwnerView,
        meta: { public: true },
      },
      {
        path: '-/stars',
        name: 'owner-stars',
        component: OwnerView,
        meta: { public: true },
      },
      { path: '-/usage', name: 'owner-usage', component: OwnerUsageView },
      { path: '-/members', name: 'org-members', component: OrgMembersView },
      { path: '-/teams', name: 'org-teams', component: OrgTeamsView },
      { path: '-/teams/:team', name: 'org-team', component: OrgTeamView },
      { path: '-/audit', name: 'org-audit', component: OrgAuditView },
      { path: '-/directory', name: 'org-directory', component: OrgDirectoryView },
      {
        path: '-/directory/teams/:team',
        name: 'org-directory-team',
        component: OrgDirectoryTeamView,
      },
      { path: '-/boards', name: 'org-boards', component: OrgBoardsView },
      { path: '-/boards/:number(\\d+)', name: 'org-board', component: OrgBoardView },
      { path: '-/milestones', name: 'org-milestones', component: OrgMilestonesView },
      {
        path: '-/milestones/:number(\\d+)',
        name: 'org-milestone',
        component: OrgMilestoneView,
      },
      {
        path: '-/settings',
        component: OrgSettingsLayout,
        children: [
          { path: '', name: 'org-settings', component: OrgSettingsView },
          { path: 'members', name: 'org-settings-members', component: OrgMembersView },
          { path: 'teams', name: 'org-settings-teams', component: OrgTeamsView },
          { path: 'policy', name: 'org-settings-policy', component: OrgPolicyView },
          { path: 'webhooks', name: 'org-settings-webhooks', component: OrgWebhooksView },
          { path: 'usage', name: 'org-settings-usage', component: OwnerUsageView },
          { path: 'audit', name: 'org-settings-audit', component: OrgAuditView },
        ],
      },
    ],
  },
  {
    path: `/${ownerParam}/:name`,
    component: RepoView,
    children: [
      { path: '', name: 'files', component: RepoFilesView, meta: { public: true } },
      { path: 'tree/:path(.*)?', name: 'tree', component: RepoFilesView, meta: { public: true } },
      {
        path: 'blob/:path(.+)',
        name: 'blob',
        component: RepoBlobView,
        meta: { public: true, wide: true },
      },
      { path: 'edit/:path(.+)', name: 'edit', component: RepoEditView, meta: { wide: true } },
      { path: 'locks', name: 'locks', component: RepoLocksView, meta: { public: true } },
      { path: 'history', name: 'history', component: RepoHistoryView, meta: { public: true } },
      {
        path: 'commit/:hash([0-9a-fA-F]{4,64})',
        name: 'commit',
        component: RepoCommitView,
        meta: { public: true, wide: true },
      },
      { path: 'branches', name: 'branches', component: RepoBranchesView },
      { path: 'tags', name: 'tags', component: RepoTagsView, meta: { public: true } },
      { path: 'labels', name: 'labels', component: RepoLabelsView, meta: { public: true } },
      {
        path: 'epics',
        name: 'epics',
        component: RepoIssuesView,
        props: { fixedType: 'epic' },
        meta: { public: true },
      },
      { path: 'issues', name: 'issues', component: RepoIssuesView, meta: { public: true } },
      { path: 'issues/new', name: 'issue-new', component: RepoIssueNewView },
      {
        path: 'issues/:number(\\d+)',
        name: 'issue',
        component: RepoIssueView,
        meta: { public: true },
      },
      {
        path: 'milestones',
        name: 'milestones',
        component: RepoMilestonesView,
        meta: { public: true },
      },
      {
        path: 'milestones/:number(\\d+)',
        name: 'milestone',
        component: RepoMilestoneView,
        meta: { public: true },
      },
      { path: 'pulls', name: 'pulls', component: RepoPullsView, meta: { public: true } },
      { path: 'pulls/new', name: 'pull-new', component: RepoPullNewView, meta: { wide: true } },
      { path: 'fork', name: 'fork', component: RepoForkView },
      ...(['', 'commits', 'checks', 'files'] as const).map((tab) => ({
        path: `pulls/:number(\\d+)${tab && `/${tab}`}`,
        name: tab ? `pull-${tab}` : 'pull',
        component: RepoPullView,
        meta: { public: true, wide: tab === 'files' },
      })),
      { path: 'policy', redirect: policyRedirect },
      { path: 'insights', name: 'insights', component: RepoInsightsView, meta: { public: true } },
      ...['members', 'roles', 'audit'].map((section) => ({
        path: section,
        redirect: settingsRedirect(section),
      })),
      { path: 'invites', redirect: settingsRedirect('members') },
      {
        path: 'settings',
        component: RepoSettingsLayout,
        children: [
          { path: '', name: 'settings', component: RepoGeneralView },
          { path: 'members', name: 'settings-members', component: RepoMembersView },
          { path: 'roles', name: 'settings-roles', component: RepoRolesView },
          { path: 'invites', redirect: settingsRedirect('members') },
          { path: 'policy', redirect: policyRedirect },
          { path: 'rules', name: 'settings-rules', component: RepoRulesView },
          { path: 'labels', redirect: labelsRedirect },
          { path: 'storage', name: 'settings-storage', component: RepoStorageView },
          { path: 'webhooks', name: 'settings-webhooks', component: RepoWebhooksView },
          { path: 'audit', name: 'settings-audit', component: RepoAuditView },
        ],
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundView,
    meta: { public: true },
  },
]

export const makeRouter = (
  history: RouterHistory = createWebHistory(),
  extraRoutes: RouteRecordRaw[] = [],
) => {
  const router = createRouter({
    history,
    routes: [...routes, ...extraRoutes],
    scrollBehavior(to) {
      if (to.hash) scrollToHash(to.hash)
    },
  })
  router.beforeEach(passwordChangeGuard)
  trackPrevious(router)
  router.afterEach((to, _from, failure) => {
    const item = failure ? null : recentFor(to)
    if (item) recordRecent(item)
  })
  return router
}
