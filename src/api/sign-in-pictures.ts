import { staticText } from './http'

/** The raw listing of the host's picture folder, or undefined when there is none or it is not JSON. */
export async function fetchPictureListing(): Promise<unknown> {
  try {
    const text = await staticText('/sign-in-pictures/')
    return text === null ? undefined : JSON.parse(text)
  } catch {
    return undefined
  }
}
