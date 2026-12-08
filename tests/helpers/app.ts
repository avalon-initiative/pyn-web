import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../../src/router'

/** The whole app opened at `path`, after the first round of requests. */
export async function mountApp(path: string, attachTo?: Element) {
  const router = makeRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const { default: App } = await import('../../src/App.vue')
  const w = mount(App, { attachTo, global: { plugins: [router] } })
  await flushPromises()
  return { w, router }
}
