import { PYN_ICON_PACK } from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { fetchHostConfig } from '../src/api/host-config'
import { applyHostConfig, parseHostConfig } from '../src/state/host-config.state'
import { hostBuiltInPicturesKey } from '../src/state/sign-in-pictures.state'
import { hostSupportKey } from '../src/state/support.state'
import { stubFetch } from './helpers/http'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const serveConfig = (res: Response | Error) =>
  stubFetch(() => (res instanceof Error ? Promise.reject(res) : Promise.resolve(res)))

describe('host configuration', () => {
  it('takes the default font set and no icon pack without a file', () => {
    const defaults = { fontSet: 'default', iconPack: null, support: true, builtInPictures: true }
    expect(parseHostConfig(undefined)).toEqual(defaults)
    expect(parseHostConfig([])).toEqual(defaults)
  })

  it('accepts each shipped font set and an icon pack object', () => {
    for (const id of ['default', 'arcade', 'system'])
      expect(parseHostConfig({ font_set: id }).fontSet).toBe(id)
    const pack = { repo: '<rect width="4" height="4" />' }
    expect(parseHostConfig({ font_set: 'arcade', icon_pack: pack, support: false })).toEqual({
      fontSet: 'arcade',
      iconPack: pack,
      support: false,
      builtInPictures: true,
    })
  })

  it('drops an unknown font set, a malformed pack and a non-boolean support with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(parseHostConfig({ font_set: 'comic', icon_pack: 'x', support: 'no' })).toEqual({
      fontSet: 'default',
      iconPack: null,
      support: true,
      builtInPictures: true,
    })
    expect(warn).toHaveBeenCalledTimes(3)
  })

  it('reads whether the built-in sign-in pictures are used and warns on a non-boolean', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(parseHostConfig({ built_in_pictures: false }).builtInPictures).toBe(false)
    expect(parseHostConfig({ built_in_pictures: true }).builtInPictures).toBe(true)
    expect(warn).not.toHaveBeenCalled()
    expect(parseHostConfig({ built_in_pictures: 'no' }).builtInPictures).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('a null pack is no pack and stays quiet', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(parseHostConfig({ font_set: 'system', icon_pack: null }).iconPack).toBeNull()
    expect(warn).not.toHaveBeenCalled()
  })

  it('sets the font set on the root and provides the pack only when configured', () => {
    const root = document.createElement('html')
    const app = createApp({})
    applyHostConfig(
      app,
      { fontSet: 'arcade', iconPack: null, support: true, builtInPictures: true },
      root,
    )
    expect(root.getAttribute('data-pyn-font-set')).toBe('arcade')
    expect(app._context.provides[PYN_ICON_PACK as symbol]).toBeUndefined()
    expect(app._context.provides[hostSupportKey as symbol]).toBe(true)
    const other = createApp({})
    const pack = { repo: '<circle r="2" />' }
    applyHostConfig(
      other,
      { fontSet: 'system', iconPack: pack, support: false, builtInPictures: false },
      root,
    )
    expect(root.getAttribute('data-pyn-font-set')).toBe('system')
    expect(other._context.provides[PYN_ICON_PACK as symbol]).toBe(pack)
    expect(other._context.provides[hostSupportKey as symbol]).toBe(false)
    expect(other._context.provides[hostBuiltInPicturesKey as symbol]).toBe(false)
  })

  it('reads /config.json and falls back when it is missing, not JSON or unreachable', async () => {
    serveConfig(new Response('{"font_set":"system"}', { status: 200 }))
    expect(await fetchHostConfig()).toEqual({ font_set: 'system' })
    serveConfig(new Response('<!doctype html>', { status: 200 }))
    expect(await fetchHostConfig()).toBeUndefined()
    serveConfig(new Response('', { status: 404 }))
    expect(await fetchHostConfig()).toBeUndefined()
    serveConfig(new Error('offline'))
    expect(await fetchHostConfig()).toBeUndefined()
  })
})
