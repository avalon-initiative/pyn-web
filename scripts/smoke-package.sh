#!/usr/bin/env bash
# Packs the package and builds a minimal composing app with one extension page against the tarball, offline.
# The app's other packages are linked from this checkout's node_modules. Run `npm run build:lib` first.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
repo="$PWD"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

die() { echo "smoke-package: $*" >&2; exit 1; }

[[ -f lib/index.js && -f lib/types/src/index.d.ts ]] || die "lib/ is missing; run npm run build:lib"

tarball="$(npm pack --silent --pack-destination "$work")"
listing="$(tar -tzf "$work/$tarball")"
for f in package/package.json package/min-server.json package/lib/index.js package/lib/types/src/index.d.ts; do
  grep -qx "$f" <<<"$listing" || die "$f is not in $tarball"
done
if grep -qE '^package/(src|dist|tests|docker|scripts)/' <<<"$listing"; then
  die "$tarball carries files outside lib/ and min-server.json"
fi

app="$work/app"
pkg="$app/node_modules/@avalon-initiative/pyn-web"
mkdir -p "$pkg" "$app/src"
tar -xzf "$work/$tarball" -C "$pkg" --strip-components=1

# Peers, runtime dependencies and the build tools, as a consumer's install would provide them.
deps="$(node -p "const p = require('$pkg/package.json'); Object.keys({ ...p.peerDependencies, ...p.dependencies }).join(' ')")"
for dep in $deps vite @vitejs/plugin-vue; do
  [[ -d "node_modules/$dep" ]] || die "node_modules/$dep is missing; run npm ci"
  mkdir -p "$(dirname "$app/node_modules/$dep")"
  ln -s "$repo/node_modules/$dep" "$app/node_modules/$dep"
done

cat >"$app/package.json" <<'JSON'
{ "name": "composing-app", "private": true, "type": "module" }
JSON
cat >"$app/index.html" <<'HTML'
<!doctype html>
<html lang="en">
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
HTML
cat >"$app/vite.config.ts" <<'TS'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],
  resolve: { dedupe: ['vue', 'vue-router'] },
  build: { chunkSizeWarningLimit: 4096 },
})
TS
cat >"$app/tsconfig.json" <<'JSON'
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "resolveJsonModule": true,
    "skipLibCheck": false,
    "noEmit": true,
    "types": ["vite/client"]
  },
  "include": ["src"]
}
JSON
cat >"$app/src/ReportsView.vue" <<'VUE'
<script setup lang="ts">
import { inject } from 'vue'
import { sessionKey } from '@avalon-initiative/pyn-web'

const session = inject(sessionKey)
</script>

<template>
  <section>smoke-extension-page {{ session?.user.value }}</section>
</template>
VUE
cat >"$app/src/main.ts" <<'TS'
import { createPynApp, configureHost, EXTENSION_PREFIX } from '@avalon-initiative/pyn-web'
import type { PynExtension } from '@avalon-initiative/pyn-web'
import minServer from '@avalon-initiative/pyn-web/min-server.json'
import '@avalon-initiative/pyn-common-ui/tokens.css'
import '@avalon-initiative/pyn-common-ui/fonts.css'
import '@avalon-initiative/pyn-common-ui/global.css'
import '@avalon-initiative/pyn-common-ui/style.css'
import ReportsView from './ReportsView.vue'

const extension: PynExtension = {
  routes: [{ path: `${EXTENSION_PREFIX}/reports`, name: 'reports', component: ReportsView }],
  navItems: [{ id: 'reports', label: 'Reports', href: `${EXTENSION_PREFIX}/reports` }],
  texts: { namespace: 'reports', languages: { en: { title: 'Reports' } } },
}
const min: string = minServer.min_server
console.info(`needs pyn server ${min}`)
const app = createPynApp(extension)
void configureHost(app).then(() => app.mount('#app'))
TS

echo "smoke-package: type-check the composing app"
# vue-i18n's own typings ask for a newer vue than exists (GenericComponentInstance); every other error counts.
set +e
typecheck="$(cd "$app" && "$repo/node_modules/.bin/vue-tsc" -p tsconfig.json 2>&1)"
status=$?
set -e
errors="$(grep -E 'error TS' <<<"$typecheck" | grep -v 'node_modules/vue-i18n/dist/vue-i18n.d.ts.*GenericComponentInstance' || true)"
if [[ $status -ne 0 && -n "$errors" ]]; then echo "$typecheck" >&2; die "the composing app does not type-check"; fi
echo "smoke-package: build the composing app"
(cd "$app" && "$repo/node_modules/.bin/vite" build --logLevel warn)

bundle="$(cat "$app"/dist/assets/*.js)"
qr="$(node -e 'process.stdout.write(require("fs").readFileSync(process.argv[1]).toString("base64").slice(-64))' "$repo/src/assets/support/kofi-qr.png")"
# The extension page, pyn-web's extension check, a pyn-common-ui page and the inlined support QR code all land in the one bundle.
for marker in smoke-extension-page 'must not declare an alias' 'Repository not found' 'https://ko-fi.com/pynlab' "$qr"; do
  grep -qF "$marker" <<<"$bundle" || die "the composed bundle lacks '$marker'"
done
echo "smoke-package: $tarball composes and builds"
