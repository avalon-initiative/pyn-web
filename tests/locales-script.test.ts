// The script that merges message files and the plugin that runs it, on throwaway projects.
import { spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { EventEmitter } from 'node:events'
import { afterAll, describe, expect, it } from 'vitest'
import config, { locales } from '../vite.config'

const root = mkdtempSync(join(tmpdir(), 'pyn-locales-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

function project(name: string): string {
  const dir = join(root, name)
  mkdirSync(join(dir, 'src/locales/en'), { recursive: true })
  writeFileSync(join(dir, 'src/locales/en/page.json'), '{"title":"Title"}')
  return dir
}

describe('the merge script run from a command line', () => {
  it('works from a folder whose name has a space', () => {
    const dir = project('a folder with spaces')
    mkdirSync(join(dir, 'scripts'))
    cpSync(resolve('scripts/locales.mjs'), join(dir, 'scripts/locales.mjs'))
    const run = spawnSync('node', [join(dir, 'scripts/locales.mjs')], { cwd: dir })
    expect(run.status).toBe(0)
    expect(JSON.parse(readFileSync(join(dir, 'src/locales/en.json'), 'utf8'))).toEqual({
      page: { title: 'Title' },
    })
  })
})

describe('the plugin of the build, the tests and the dev server', () => {
  it('is part of the configuration', () => {
    const { plugins } = (config as (env: object) => { plugins: { name?: string }[] })({
      mode: 'test',
      command: 'serve',
    })
    expect(plugins.map((p) => p.name)).toContain('pyn-locales')
  })

  it('puts the files together at the start, on a fresh checkout', () => {
    const dir = project('fresh')
    expect(existsSync(join(dir, 'src/locales/en.json'))).toBe(false)
    ;(locales(dir).config as () => void)()
    expect(JSON.parse(readFileSync(join(dir, 'src/locales/en.json'), 'utf8')).page.title).toBe(
      'Title',
    )
  })

  it('sees a new file while the dev server runs', () => {
    const dir = project('watch')
    const watcher = new EventEmitter() as EventEmitter & { add: (p: string) => void }
    const watched: string[] = []
    watcher.add = (p) => void watched.push(p)
    const plugin = locales(dir)
    ;(plugin.configureServer as (s: object) => void)({ watcher })
    expect(watched).toEqual([join(dir, 'src/locales/en')])
    writeFileSync(join(dir, 'src/locales/en/other.json'), '{"a":"A"}')
    watcher.emit('all', 'add', join(dir, 'src/locales/en/other.json'))
    expect(JSON.parse(readFileSync(join(dir, 'src/locales/en.json'), 'utf8')).other.a).toBe('A')
  })
})
