/// <reference types="vitest/config" />
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import { writeLocales } from '@avalon-initiative/pyn-common-ui/tools/locales.mjs'

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8'))

// The checkout first: GITHUB_SHA is a pull request's merge commit, or the repository of a consumer building this one.
function revision(): string {
  try {
    return execSync('git rev-parse HEAD', {
      cwd: import.meta.dirname,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .slice(0, 7)
  } catch {
    return process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'
  }
}

const api = process.env.PYN_API ?? 'http://127.0.0.1:7878'

// Peer and runtime dependencies stay imports, so a composing build resolves one copy of each.
const external = Object.keys({ ...pkg.peerDependencies, ...pkg.dependencies })
const isExternal = (id: string) => external.some((dep) => id === dep || id.startsWith(`${dep}/`))

// Puts src/locales/en/*.json together into src/locales/en.json, once and again when one changes.
export function locales(root = import.meta.dirname): Plugin {
  const dir = resolve(root, 'src/locales/en')
  return {
    name: 'pyn-locales',
    config: () => void writeLocales(root),
    configureServer(server) {
      server.watcher.add(dir)
      server.watcher.on('all', (_event, file) => {
        if (file.startsWith(dir)) writeLocales(root)
      })
    },
  }
}

// Dev: /v1 is proxied to pyn-server so the browser needs no CORS.
// `--mode lib` builds the package (lib/) from src/index.ts instead of the static site (dist/).
export default defineConfig(({ mode }) => ({
  plugins: [locales(), vue()],
  define: {
    __WEB_VERSION__: JSON.stringify(pkg.version),
    __WEB_REVISION__: JSON.stringify(revision()),
  },
  resolve: { dedupe: ['vue'] },
  server: {
    proxy: { '/v1': api, '/healthz': api, '/openapi.json': api },
  },
  build:
    mode === 'lib'
      ? {
          outDir: 'lib',
          lib: {
            entry: resolve(import.meta.dirname, 'src/index.ts'),
            formats: ['es' as const],
            fileName: 'index',
          },
          sourcemap: true,
          rollupOptions: { external: isExternal },
        }
      : {},
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
}))
