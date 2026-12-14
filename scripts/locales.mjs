// Puts the one-file-per-component messages (`src/locales/en/<name>.json`) together into `src/locales/en.json`.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const NAME = /^[a-z][A-Za-z0-9]*$/

/** The merged messages: each file's content under its camelCase file name. */
export function mergeLocales(root = '.') {
  const dir = join(root, 'src/locales/en')
  const merged = {}
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json')) continue
    const name = file.slice(0, -'.json'.length)
    if (!NAME.test(name))
      throw new Error(`${file}: name the file in camelCase, such as signIn.json`)
    const content = JSON.parse(readFileSync(join(dir, file), 'utf8'))
    if (content === null || typeof content !== 'object' || Array.isArray(content))
      throw new Error(`${file}: must hold an object of messages`)
    merged[name] = content
  }
  return merged
}

/** Writes the merged messages to `src/locales/en.json` when they changed. */
export function writeLocales(root = '.') {
  const target = join(root, 'src/locales/en.json')
  const text = `${JSON.stringify(mergeLocales(root), null, 2)}\n`
  let current = ''
  try {
    current = readFileSync(target, 'utf8')
  } catch {
    mkdirSync(dirname(target), { recursive: true })
  }
  if (current !== text) writeFileSync(target, text)
  return target
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeLocales()
