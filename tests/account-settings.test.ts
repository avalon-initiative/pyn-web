import {
  PynCommentOrder,
  PynCommitEmail,
  PynEmailAddresses,
  PynProfileForm,
  PynUsernameChange,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import * as admin from '../src/api/admin'
import * as auth from '../src/api/auth'
import * as emails from '../src/api/emails'
import * as preferences from '../src/api/preferences'
import * as profile from '../src/api/profile'
import * as repos from '../src/api/repos'
import * as username from '../src/api/username'
import { ApiError } from '../src/api/client'
import { makeRouter } from '../src/router'
import { sessionKey } from '../src/state/context.state'
import { commitEmailError } from '../src/state/commit-email.state'
import { commentOrder, resetPreferences } from '../src/state/preferences.state'
import EmailAddressesView from '../src/views/EmailAddressesView.vue'
import ProfileSettingsView from '../src/views/ProfileSettingsView.vue'
import UsernameView from '../src/views/UsernameView.vue'

vi.mock('../src/api/admin')
vi.mock('../src/api/auth')
vi.mock('../src/api/emails')
vi.mock('../src/api/preferences')
vi.mock('../src/api/profile')
vi.mock('../src/api/repos')
vi.mock('../src/api/username')

const user = ref('root')
const provide = { [sessionKey as symbol]: { user, admin: ref(false), expire: vi.fn() } }
const mountView = (c: object) => mount(c, { global: { provide } })

beforeEach(() => {
  vi.resetAllMocks()
  resetPreferences()
  vi.mocked(preferences.fetchPreferences).mockResolvedValue({ comment_order: 'oldest_first' })
  user.value = 'root'
  vi.mocked(admin.fetchMe).mockResolvedValue({
    id: 'a',
    user: 'root',
    has_password: true,
    profile: { display_name: 'Root' },
  })
})

describe('account settings routes', () => {
  it.each([
    ['/_/settings/profile', 'profile-settings'],
    ['/_/settings/emails', 'emails'],
    ['/_/settings/username', 'username'],
  ])('routes %s', (path, name) => {
    expect(makeRouter(createMemoryHistory()).resolve(path).name).toBe(name)
  })
})

describe('ProfileSettingsView', () => {
  it('loads the comment order once and saves only that field on change', async () => {
    vi.mocked(preferences.updatePreferences).mockResolvedValue({ comment_order: 'newest_first' })
    const w = mountView(ProfileSettingsView)
    await flushPromises()
    mountView(ProfileSettingsView)
    await flushPromises()
    expect(preferences.fetchPreferences).toHaveBeenCalledTimes(1)
    const control = w.findComponent(PynCommentOrder)
    expect(control.props('order')).toBe('oldest_first')
    control.vm.$emit('change', 'newest_first')
    await flushPromises()
    expect(preferences.updatePreferences).toHaveBeenCalledWith({ comment_order: 'newest_first' })
    expect(control.props('order')).toBe('newest_first')
    expect(commentOrder.value).toBe('newest_first')
  })

  it('shows the save error and keeps the stored order', async () => {
    vi.mocked(preferences.updatePreferences).mockRejectedValue(
      new ApiError(400, 'bad_request', 'invalid comment order'),
    )
    const w = mountView(ProfileSettingsView)
    await flushPromises()
    const control = w.findComponent(PynCommentOrder)
    control.vm.$emit('change', 'newest_first')
    await flushPromises()
    expect(control.props('error')).toBeTruthy()
    expect(control.props('order')).toBe('oldest_first')
  })

  it('hides the comment order when the server has no preferences', async () => {
    vi.mocked(preferences.fetchPreferences).mockRejectedValue(new ApiError(404, 'not_found', 'no'))
    const w = mountView(ProfileSettingsView)
    await flushPromises()
    expect(w.findComponent(PynCommentOrder).exists()).toBe(false)
    expect(commentOrder.value).toBe('oldest_first')
  })

  it('loads the profile and saves it', async () => {
    const saved = { display_name: 'New', avatar_url: '/a?v=1' }
    vi.mocked(profile.saveProfile).mockResolvedValue(saved)
    const w = mountView(ProfileSettingsView)
    await flushPromises()
    const form = w.findComponent(PynProfileForm)
    expect(form.props('profile')).toEqual({ display_name: 'Root' })
    form.vm.$emit('save', { display_name: 'New' })
    await flushPromises()
    expect(profile.saveProfile).toHaveBeenCalledWith({ display_name: 'New' })
    expect(form.props('success')).toBe('Profile saved.')
    expect(form.props('avatarUrl')).toBe('/a?v=1')
  })

  it('passes the visibility flags and sends them whole when saving', async () => {
    const flags = {
      avatar: true,
      display_name: true,
      bio: true,
      location: true,
      company: true,
      links: true,
      starred: false,
    }
    vi.mocked(admin.fetchMe).mockResolvedValue({
      profile: { display_name: 'Root', visibility: { starred: false } },
    } as never)
    vi.mocked(profile.saveProfile).mockResolvedValue({ visibility: flags })
    const w = mountView(ProfileSettingsView)
    await flushPromises()
    const form = w.findComponent(PynProfileForm)
    expect(form.props('visibility')).toEqual({ starred: false })
    form.vm.$emit('save', { display_name: 'Root', visibility: flags })
    await flushPromises()
    expect(profile.saveProfile).toHaveBeenCalledWith({ display_name: 'Root', visibility: flags })
    expect(form.props('visibility')).toEqual(flags)
  })

  it('uploads and removes the avatar, showing server errors', async () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    vi.mocked(profile.uploadAvatar).mockRejectedValue(new ApiError(413, 'too_large', 'too big'))
    vi.mocked(profile.removeAvatar).mockResolvedValue({})
    const w = mountView(ProfileSettingsView)
    await flushPromises()
    const form = w.findComponent(PynProfileForm)
    form.vm.$emit('avatar', file)
    await flushPromises()
    expect(profile.uploadAvatar).toHaveBeenCalledWith(file)
    expect(form.props('avatarError')).not.toBe('')
    form.vm.$emit('removeAvatar')
    await flushPromises()
    expect(profile.removeAvatar).toHaveBeenCalled()
    expect(form.props('avatarError')).toBe('')
  })
})

describe('EmailAddressesView', () => {
  const list = [
    { address: 'a@x.io', verified: true, primary: true, added_at: '2026-01-01T00:00:00Z' },
  ]

  it('adds, then refetches and marks the address as sent', async () => {
    vi.mocked(emails.listEmails).mockResolvedValue(list)
    vi.mocked(emails.addEmail).mockResolvedValue(list[0]!)
    const w = mountView(EmailAddressesView)
    await flushPromises()
    const c = w.findComponent(PynEmailAddresses)
    c.vm.$emit('add', 'b@x.io')
    await flushPromises()
    expect(emails.addEmail).toHaveBeenCalledWith('b@x.io')
    expect(emails.listEmails).toHaveBeenCalledTimes(2)
    expect(c.props('sent')).toBe('b@x.io')
  })

  it('sets primary, removes and surfaces a refusal', async () => {
    vi.mocked(emails.listEmails).mockResolvedValue(list)
    const w = mountView(EmailAddressesView)
    await flushPromises()
    const c = w.findComponent(PynEmailAddresses)
    c.vm.$emit('primary', 'a@x.io')
    c.vm.$emit('remove', 'a@x.io')
    await flushPromises()
    expect(emails.setPrimaryEmail).toHaveBeenCalledWith('a@x.io')
    expect(emails.removeEmail).toHaveBeenCalledWith('a@x.io')
    vi.mocked(emails.resendEmail).mockRejectedValue(new ApiError(409, 'email_unavailable', 'taken'))
    c.vm.$emit('resend', 'a@x.io')
    await flushPromises()
    expect(c.props('error')).not.toBe('')
  })
})

describe('commit email', () => {
  const list = [
    { address: 'a@x.io', verified: true, primary: true, added_at: '2026-01-01T00:00:00Z' },
    { address: 'b@x.io', verified: true, primary: false, added_at: '2026-01-02T00:00:00Z' },
  ]
  const kept = {
    keep_private: true,
    private_address: '1+root@users.noreply.pyn.test',
    address: '1+root@users.noreply.pyn.test',
  }
  const chosen = { ...kept, keep_private: false, chosen: 'b@x.io', address: 'b@x.io' }

  const open = async () => {
    vi.mocked(emails.listEmails).mockResolvedValue(list)
    vi.mocked(emails.fetchCommitEmail).mockResolvedValue(kept)
    const w = mountView(EmailAddressesView)
    await flushPromises()
    return w
  }

  it('loads the setting with the account addresses', async () => {
    const c = (await open()).findComponent(PynCommitEmail)
    expect(c.props('commitEmail')).toEqual(kept)
    expect(c.props('emails')).toEqual(list)
  })

  it('saves a picked address and shows the setting the server returns', async () => {
    vi.mocked(emails.setCommitEmail).mockResolvedValue(chosen)
    const c = (await open()).findComponent(PynCommitEmail)
    c.vm.$emit('change', { keep_private: false, address: 'b@x.io' })
    await flushPromises()
    expect(emails.setCommitEmail).toHaveBeenCalledWith({ keep_private: false, address: 'b@x.io' })
    expect(c.props('commitEmail')).toEqual(chosen)
    expect(c.props('busy')).toBe(false)
  })

  it('shows a refusal inline and clears it on the next try', async () => {
    vi.mocked(emails.setCommitEmail).mockRejectedValueOnce(
      new ApiError(409, 'email_refused', 'not verified'),
    )
    const c = (await open()).findComponent(PynCommitEmail)
    c.vm.$emit('change', { keep_private: false, address: 'b@x.io' })
    await flushPromises()
    expect(c.props('error')).toBe(commitEmailError(new ApiError(409, 'email_refused', '')))
    expect(c.props('commitEmail')).toEqual(kept)
    vi.mocked(emails.setCommitEmail).mockResolvedValue(kept)
    c.vm.$emit('change', { keep_private: true })
    await flushPromises()
    expect(c.props('error')).toBe('')
  })

  it('refetches the setting after an address is removed', async () => {
    const w = await open()
    vi.mocked(emails.fetchCommitEmail).mockResolvedValue(kept)
    w.findComponent(PynEmailAddresses).vm.$emit('remove', 'b@x.io')
    await flushPromises()
    expect(emails.removeEmail).toHaveBeenCalledWith('b@x.io')
    expect(emails.fetchCommitEmail).toHaveBeenCalledTimes(2)
  })

  it('keeps the setting when the removal fails', async () => {
    vi.mocked(emails.removeEmail).mockRejectedValue(new ApiError(409, 'email_refused', 'last'))
    const w = await open()
    w.findComponent(PynEmailAddresses).vm.$emit('remove', 'a@x.io')
    await flushPromises()
    expect(emails.fetchCommitEmail).toHaveBeenCalledTimes(1)
  })

  it('shows the list and the error when the setting fails to load', async () => {
    vi.mocked(emails.listEmails).mockResolvedValue(list)
    vi.mocked(emails.fetchCommitEmail).mockRejectedValue(new ApiError(500, 'oops', 'down'))
    const w = mountView(EmailAddressesView)
    await flushPromises()
    expect(w.findComponent(PynCommitEmail).exists()).toBe(false)
    expect(w.findComponent(PynEmailAddresses).props('emails')).toEqual(list)
    expect(w.findComponent(PynEmailAddresses).props('error')).toBe('down')
  })

  it.each(['invalid_request', 'email_not_found', 'email_refused'])(
    'words %s for the commit email',
    (code) => {
      const text = commitEmailError(new ApiError(400, code, 'raw'))
      expect(text).not.toBe('raw')
      expect(text).not.toBe('')
    },
  )

  it('reads other errors as everywhere else', () => {
    expect(commitEmailError(new ApiError(500, 'oops', 'down'))).toBe('down')
  })
})

describe('UsernameView', () => {
  it('passes the account state and refreshes the session after a rename', async () => {
    vi.mocked(repos.listRepos).mockResolvedValue({
      repos: [{ owner: 'root', name: 'game' } as never],
      next_after: null,
    })
    vi.mocked(username.renameAccount).mockResolvedValue({
      old_name: 'root',
      new_name: 'boss',
      repositories: ['boss/game'],
    })
    vi.mocked(auth.restoreSession).mockResolvedValue({ user: 'boss', csrf_token: 't' } as never)
    const w = mountView(UsernameView)
    await flushPromises()
    const c = w.findComponent(PynUsernameChange)
    expect(c.props('hasPassword')).toBe(true)
    expect(c.props('repositories')).toEqual(['root/game'])
    c.vm.$emit('rename', { username: 'boss', password: 'pw' })
    await flushPromises()
    expect(username.renameAccount).toHaveBeenCalledWith({ username: 'boss', password: 'pw' })
    expect(user.value).toBe('boss')
    expect(c.props('repositories')).toEqual(['boss/game'])
  })

  it('previews the stored form of the typed name', async () => {
    vi.mocked(repos.listRepos).mockResolvedValue({ repos: [], next_after: null })
    const w = mountView(UsernameView)
    await flushPromises()
    const c = w.findComponent(PynUsernameChange)
    c.vm.$emit('nameInput', 'Big Boss')
    await flushPromises()
    expect(c.props('nameCanonical')).toBe('big-boss')
  })

  it('shows a refusal', async () => {
    vi.mocked(repos.listRepos).mockResolvedValue({ repos: [], next_after: null })
    vi.mocked(username.renameAccount).mockRejectedValue(new ApiError(409, 'user_exists', 'taken'))
    const w = mountView(UsernameView)
    await flushPromises()
    const c = w.findComponent(PynUsernameChange)
    c.vm.$emit('rename', { username: 'boss' })
    await flushPromises()
    expect(c.props('error')).not.toBe('')
    expect(user.value).toBe('root')
  })
})
