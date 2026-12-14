import { AUTH_PICTURES } from '@avalon-initiative/pyn-common-ui'
import type { AuthPicture, AuthPictureFile } from '@avalon-initiative/pyn-common-ui'
import { computed, inject, ref, watch } from 'vue'
import type { InjectionKey, Ref } from 'vue'
import { fetchPictureListing } from '../api/sign-in-pictures'

/** Provided as false when the host turned the built-in sign-in pictures off. */
export const hostBuiltInPicturesKey: InjectionKey<boolean> = Symbol('pyn-host-built-in-pictures')

export const PICTURES_PATH = '/sign-in-pictures/'
/** A file larger than this is not used. */
export const PICTURE_MAX_BYTES = 2 * 1024 * 1024
/** How long the picture side waits for the listing before settling on the built-in pictures. */
export const LISTING_WAIT_MS = 1000

const NAME = /^(.+)\.(svg|png|webp|jpe?g)$/i
const DARK = /^(.+)\.dark$/

interface Entry {
  name: string
  size: number | undefined
}

function entriesOf(listing: unknown): Entry[] {
  if (!Array.isArray(listing)) return []
  const out: Entry[] = []
  for (const e of listing) {
    if (typeof e !== 'object' || e === null) continue
    const { name, type, size } = e as Record<string, unknown>
    if (typeof name !== 'string' || name.startsWith('.') || name.includes('/')) continue
    if (type === 'directory') continue
    out.push({ name, size: typeof size === 'number' ? size : undefined })
  }
  return out
}

const usable = (e: Entry) => e.size === undefined || e.size <= PICTURE_MAX_BYTES
const address = (name: string) => PICTURES_PATH + encodeURIComponent(name)

/**
 * Maps the folder listing to pictures: `name.<ext>` is one, `name.dark.<ext>` its dark version whatever the type of
 * either. A dark file alone, a file over the size limit or any other kind of file is ignored.
 */
export function mapPictures(listing: unknown): AuthPictureFile[] {
  const darks = new Map<string, Entry>()
  const lights: { entry: Entry; stem: string }[] = []
  for (const entry of entriesOf(listing)) {
    const m = NAME.exec(entry.name)
    if (!m) continue
    const dark = DARK.exec(m[1])
    if (dark) darks.set(dark[1], entry)
    else lights.push({ entry, stem: m[1] })
  }
  return lights
    .filter(({ entry }) => usable(entry))
    .sort((a, b) => (a.entry.name < b.entry.name ? -1 : 1))
    .map(({ entry, stem }) => {
      const dark = darks.get(stem)
      const picture: AuthPictureFile = { id: entry.name, src: address(entry.name) }
      if (dark && usable(dark)) picture.srcDark = address(dark.name)
      return picture
    })
}

let known: AuthPictureFile[] | undefined

/** Forgets what was listed, for tests. */
export function resetPictures() {
  known = undefined
}

/**
 * The pictures for the sign-in layouts. The listing is asked for once `wanted` turns true, never before the form can be
 * used; until it answers (or `wait` runs out) the picture side stays plain, and after that the list never changes, so a
 * shown picture is not replaced. A late or failed answer is kept for the next time the page opens.
 */
export function useAuthPictures(wanted: Ref<boolean>, wait = LISTING_WAIT_MS) {
  const builtIn = inject(hostBuiltInPicturesKey, true)
  const added = ref<AuthPictureFile[]>(known ?? [])
  const settled = ref(known !== undefined)
  let started = settled.value

  async function load() {
    const timer = setTimeout(() => (settled.value = true), wait)
    const mapped = mapPictures(await fetchPictureListing())
    known = mapped
    if (!settled.value) added.value = mapped
    clearTimeout(timer)
    settled.value = true
  }

  watch(
    wanted,
    (on) => {
      if (!on || started) return
      started = true
      void load()
    },
    { immediate: true },
  )

  const pictures = computed<AuthPicture[]>(() => [
    ...(builtIn ? AUTH_PICTURES : []),
    ...added.value,
  ])
  const picture = computed(() => (settled.value ? undefined : 'none'))
  return { pictures, picture }
}
