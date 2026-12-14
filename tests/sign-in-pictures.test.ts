import { AUTH_PICTURES } from '@avalon-initiative/pyn-common-ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'
import { fetchPictureListing } from '../src/api/sign-in-pictures'
import {
  PICTURE_MAX_BYTES,
  hostBuiltInPicturesKey,
  mapPictures,
  resetPictures,
  useAuthPictures,
} from '../src/state/sign-in-pictures.state'
import { stubFetch } from './helpers/http'

const file = (name: string, size = 1000, type = 'file') => ({ name, type, mtime: 'x', size })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  resetPictures()
})

describe('mapping the folder listing', () => {
  it('shows nothing for an empty or unusable listing', () => {
    expect(mapPictures([])).toEqual([])
    for (const bad of [undefined, null, {}, 'x', [1, null, {}]])
      expect(mapPictures(bad)).toEqual([])
  })

  it('takes the four image types in any letter case and drops other files', () => {
    const names = ['a.svg', 'b.PNG', 'c.webp', 'd.jpg', 'e.jpeg']
    expect(mapPictures(names.map((n) => file(n))).map((p) => p.id)).toEqual(names)
    const rest = ['f.gif', 'g.txt', 'h.html', 'i', 'j.svg.txt', '.svg', 'k.png.exe']
    expect(mapPictures(rest.map((n) => file(n)))).toEqual([])
  })

  it('ignores hidden files, folders and names with a slash', () => {
    expect(
      mapPictures([file('.hidden.png'), file('sub.png', 0, 'directory'), file('a/b.png')]),
    ).toEqual([])
  })

  it('addresses a file inside the folder, escaping the name', () => {
    expect(mapPictures([file('my pic#1.svg')])).toEqual([
      { id: 'my pic#1.svg', src: '/sign-in-pictures/my%20pic%231.svg' },
    ])
  })

  it('pairs name.dark.<ext> with name.<ext> whatever the type of either', () => {
    const pictures = mapPictures([
      file('sea.webp'),
      file('sea.dark.svg'),
      file('hill.svg'),
      file('hill.dark.svg'),
      file('plain.png'),
    ])
    expect(pictures).toEqual([
      {
        id: 'hill.svg',
        src: '/sign-in-pictures/hill.svg',
        srcDark: '/sign-in-pictures/hill.dark.svg',
      },
      { id: 'plain.png', src: '/sign-in-pictures/plain.png' },
      {
        id: 'sea.webp',
        src: '/sign-in-pictures/sea.webp',
        srcDark: '/sign-in-pictures/sea.dark.svg',
      },
    ])
  })

  it('ignores a dark version with no light one', () => {
    expect(mapPictures([file('only.dark.png')])).toEqual([])
  })

  it('does not use a file over 2 MB, and drops only an oversized dark version', () => {
    const big = PICTURE_MAX_BYTES + 1
    expect(mapPictures([file('big.png', big), file('big.dark.png')])).toEqual([])
    expect(mapPictures([file('edge.png', PICTURE_MAX_BYTES)]).length).toBe(1)
    expect(mapPictures([file('a.png'), file('a.dark.png', big)])).toEqual([
      { id: 'a.png', src: '/sign-in-pictures/a.png' },
    ])
  })

  it('uses a file whose listing has no size', () => {
    expect(mapPictures([{ name: 'a.png', type: 'file' }]).length).toBe(1)
  })
})

describe('reading the listing', () => {
  it('returns the parsed list and undefined for a missing folder, a page or a failed request', async () => {
    stubFetch(() => Promise.resolve(new Response('[{"name":"a.png"}]', { status: 200 })))
    expect(await fetchPictureListing()).toEqual([{ name: 'a.png' }])
    stubFetch(() => Promise.resolve(new Response('', { status: 404 })))
    expect(await fetchPictureListing()).toBeUndefined()
    stubFetch(() => Promise.resolve(new Response('<!doctype html>', { status: 200 })))
    expect(await fetchPictureListing()).toBeUndefined()
    stubFetch(() => Promise.reject(new Error('down')))
    expect(await fetchPictureListing()).toBeUndefined()
  })
})

function mountPictures(builtIn: boolean, wanted = ref(true), wait = 1000) {
  let out!: ReturnType<typeof useAuthPictures>
  const app = createApp(
    defineComponent({
      setup() {
        out = useAuthPictures(wanted, wait)
        return () => h('div')
      },
    }),
  )
  app.provide(hostBuiltInPicturesKey, builtIn)
  app.mount(document.createElement('div'))
  return { ...out, wanted }
}

const listing = (body: unknown) =>
  stubFetch(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200 })))
const ids = (list: { id: string }[]) => list.map((p) => p.id)

describe('the pictures of the sign-in layouts', () => {
  beforeEach(() => resetPictures())

  it('keeps the picture side plain and asks nothing until the page is shown', async () => {
    const f = listing([file('a.png')])
    const p = mountPictures(true, ref(false))
    await vi.waitFor(() => undefined)
    expect(f).not.toHaveBeenCalled()
    expect(p.picture.value).toBe('none')
    p.wanted.value = true
    await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('adds the folder pictures beside the built-in ones', async () => {
    listing([file('a.png'), file('a.dark.png'), file('b.txt')])
    const p = mountPictures(true)
    await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
    expect(ids(p.pictures.value)).toEqual([...ids(AUTH_PICTURES), 'a.png'])
  })

  it('uses only the folder pictures when the built-in ones are off', async () => {
    listing([file('a.png')])
    const p = mountPictures(false)
    await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
    expect(ids(p.pictures.value)).toEqual(['a.png'])
  })

  it('shows the plain side with the built-in ones off and an empty folder', async () => {
    listing([])
    const p = mountPictures(false)
    await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
    expect(p.pictures.value).toEqual([])
  })

  it('keeps the built-in pictures when the listing is missing or broken', async () => {
    for (const res of [new Response('', { status: 404 }), new Response('nope', { status: 200 })]) {
      resetPictures()
      stubFetch(() => Promise.resolve(res.clone()))
      const p = mountPictures(true)
      await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
      expect(ids(p.pictures.value)).toEqual(ids(AUTH_PICTURES))
    }
    resetPictures()
    stubFetch(() => Promise.reject(new Error('down')))
    const p = mountPictures(true)
    await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
    expect(ids(p.pictures.value)).toEqual(ids(AUTH_PICTURES))
  })

  it('settles on the built-in pictures when the listing is slow and never changes them after', async () => {
    vi.useFakeTimers()
    let answer!: (r: Response) => void
    stubFetch(() => new Promise<Response>((r) => (answer = r)))
    const p = mountPictures(true, ref(true), 1000)
    await nextTick()
    expect(p.picture.value).toBe('none')
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(p.picture.value).toBeUndefined()
    const shown = p.pictures.value
    answer(new Response(JSON.stringify([file('late.png')]), { status: 200 }))
    await vi.advanceTimersByTimeAsync(10)
    expect(p.pictures.value).toBe(shown)
    expect(ids(p.pictures.value)).toEqual(ids(AUTH_PICTURES))
  })

  it('uses a late answer the next time the page opens', async () => {
    vi.useFakeTimers()
    let answer!: (r: Response) => void
    const f = stubFetch(() => new Promise<Response>((r) => (answer = r)))
    const first = mountPictures(true, ref(true), 1000)
    await vi.advanceTimersByTimeAsync(1000)
    answer(new Response(JSON.stringify([file('late.png')]), { status: 200 }))
    await vi.advanceTimersByTimeAsync(10)
    expect(ids(first.pictures.value)).not.toContain('late.png')
    const next = mountPictures(true)
    expect(next.picture.value).toBeUndefined()
    expect(ids(next.pictures.value)).toContain('late.png')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('asks again each time the page opens and keeps what is shown', async () => {
    const f = listing([file('a.png')])
    const wanted = ref(true)
    const p = mountPictures(true, wanted)
    await vi.waitFor(() => expect(p.picture.value).toBeUndefined())
    const shown = p.pictures.value
    listing([file('a.png'), file('new.png')])
    wanted.value = false
    wanted.value = true
    await vi.waitFor(() => expect(mountPictures(true).pictures.value.length).toBe(shown.length + 1))
    expect(p.pictures.value).toBe(shown)
    expect(f).toHaveBeenCalledTimes(1)
  })
})
