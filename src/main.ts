import { createApp, h } from 'vue'
import { PynLoading, PynShell } from '@avalon-initiative/pyn-common-ui'
import { createPynApp } from './app'
import { configureHost } from './state/host-config.state'
import { translate } from './state/i18n.state'
import '@avalon-initiative/pyn-common-ui/tokens.css'
import '@avalon-initiative/pyn-common-ui/fonts.css'
import '@avalon-initiative/pyn-common-ui/global.css'
import '@avalon-initiative/pyn-common-ui/style.css'

const app = createPynApp()
// Shown while the host's configuration loads, so the page is not blank.
const loading = createApp({
  render: () =>
    h(PynShell, null, {
      default: () => h(PynLoading, { variant: 'block', label: translate('app.start.loading') }),
    }),
})
loading.mount('#app')
void configureHost(app).then(() => {
  loading.unmount()
  app.mount('#app')
})
