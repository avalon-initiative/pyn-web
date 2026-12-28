import { createApp, h, ref } from 'vue'
import { PynShell } from '@avalon-initiative/pyn-common-ui'
import { createPynApp } from './app'
import { configureHost } from './state/host-config.state'
import { SLOW_START_MS } from './state/start.state'
import StartView from './views/StartView.vue'
import '@avalon-initiative/pyn-common-ui/tokens.css'
import '@avalon-initiative/pyn-common-ui/fonts.css'
import '@avalon-initiative/pyn-common-ui/global.css'
import '@avalon-initiative/pyn-common-ui/style.css'

const app = createPynApp()
// Shown while the host's configuration loads, so the page is not blank.
const slow = ref(false)
const loading = createApp({
  render: () => h(PynShell, null, { default: () => h(StartView, { slow: slow.value }) }),
})
loading.mount('#app')
const timer = setTimeout(() => (slow.value = true), SLOW_START_MS)
void configureHost(app).then(() => {
  clearTimeout(timer)
  loading.unmount()
  app.mount('#app')
})
