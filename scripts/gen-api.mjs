// Generates src/api/schema.gen.ts from pyn-server's OpenAPI document.
// Source: the pyn ref from openapi-ref.sh; PYN_OPENAPI (path or URL) overrides it except under `--check`.
// `--check` fails on drift; `--main` and `--optional` regenerate from pyn main and record the commit.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(import.meta.url), '../..')
const target = resolve(root, 'src/api/schema.gen.ts')
const bin = (name) => resolve(root, 'node_modules/.bin', name)

const check = process.argv.includes('--check')
const main = ['--main', '--optional'].find((flag) => process.argv.includes(flag))
const override = check ? undefined : process.env.PYN_OPENAPI

function recordedSource() {
  const mode = check ? [] : [main ?? '--update']
  let ref
  try {
    ref = execFileSync('bash', [resolve(root, 'scripts/openapi-ref.sh'), ...mode], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim()
  } catch {
    process.exit(1)
  }
  const repo = process.env.PYN_REPO ?? 'avalon-initiative/pyn'
  return `https://raw.githubusercontent.com/${repo}/${ref}/docs/generated/openapi.json`
}

if (override && main) {
  console.error(`${main} and PYN_OPENAPI exclude each other`)
  process.exit(1)
}
const source = override || recordedSource()
console.log(`api: ${check ? 'checking' : 'generating'} against ${source}`)

const raw = execFileSync(bin('openapi-typescript'), [source], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
const generated = execFileSync(bin('prettier'), ['--stdin-filepath', target], {
  input: raw,
  encoding: 'utf8',
})

if (check) {
  if (generated !== readFileSync(target, 'utf8')) {
    console.error('src/api/schema.gen.ts is out of date: run `npm run api:generate`')
    process.exit(1)
  }
} else {
  writeFileSync(target, generated)
}
