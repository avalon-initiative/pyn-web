// The check for texts in templates and prop defaults, missing and unused keys, and the merge of message files, on throwaway projects.
import { ESLint } from 'eslint'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { mergeLocales, writeLocales } from '@avalon-initiative/pyn-common-ui/tools/locales.mjs'

const root = mkdtempSync(join(tmpdir(), 'pyn-texts-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

const RULE = 'pyn-texts/no-raw-text'
const put = (file: string, text: string) => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), text)
}
const script = (body: string) =>
  `<script setup lang="ts">\nimport { useT } from '../state/i18n.state'\nconst { t } = useT()\n${body}\n</script>\n`
const rules = async (file: string) => {
  const [result] = await new ESLint({ cwd: root }).lintFiles([file])
  return result.messages.map((m) => m.ruleId)
}
const count = async (file: string) => (await rules(file)).filter((r) => r === RULE).length
const component = (name: string, source: string) => put(`src/views/${name}.vue`, source)

put(
  'eslint.config.mjs',
  `export { default } from ${JSON.stringify(resolve('eslint.config.mjs'))}\n`,
)
put(
  'src/locales/en/page.json',
  JSON.stringify({ title: 'Title', unused: 'Never shown', account: 'Account {user}.' }),
)
writeLocales(root)

component(
  'Clean',
  `${script("const title = t('page.title')")}<template><h1>{{ title }}</h1><b>·</b> PYN <i>{{ '✓' }}</i></template>\n`,
)
component('Text', `<template><h1>Hello</h1></template>\n`)
component('Attr', `<template><X aria-label="Close" confirm-label="Yes" help="Hi" /></template>\n`)
component(
  'Bound',
  `<template><X :title="a ? 'Yes' : 'No'" :label="a ?? 'Lbl'" /><p>{{ a || 'Empty' }}</p></template>\n`,
)
component(
  'Old',
  `<script setup lang="ts">\n/* eslint-disable ${RULE} */\n</script>\n<template><h1>Hello</h1></template>\n`,
)
component(
  'Stale',
  `<script setup lang="ts">\n/* eslint-disable ${RULE} */\n</script>\n<template><i /></template>\n`,
)
put('src/locales/es.json', JSON.stringify({ page: { title: 'Título' } }))
put('src/locales/pt.json', JSON.stringify({ page: { title: 'T', typo: 'Erro' } }))
component(
  'Slots',
  `${script('')}<template><I18nT keypath="page.account"><template #user><b>x</b></template></I18nT></template>\n`,
)
component('Missing', `${script("const x = t('page.nope')")}<template><p>{{ x }}</p></template>\n`)

describe('the text check', () => {
  it('passes a view whose texts come from messages, symbols and the name PYN', async () => {
    expect(await rules('src/views/Clean.vue')).toEqual([])
  })

  it('refuses text in a template, in text attributes and in bound expressions', async () => {
    expect(await count('src/views/Text.vue')).toBe(1)
    expect(await count('src/views/Attr.vue')).toBe(3)
    expect(await count('src/views/Bound.vue')).toBe(4)
  })

  it('lets a view with the disable comment through, and refuses a stale comment', async () => {
    expect(await rules('src/views/Old.vue')).toEqual([])
    expect(await rules('src/views/Stale.vue')).toEqual([null])
  })

  it('refuses a key that is not in the message files', async () => {
    expect(await rules('src/views/Missing.vue')).toContain('@intlify/vue-i18n/no-missing-keys')
  })

  it('refuses a key nothing uses', async () => {
    const [result] = await new ESLint({ cwd: root }).lintFiles(['src/locales/en.json'])
    const unused = result.messages.filter((m) => m.ruleId === '@intlify/vue-i18n/no-unused-keys')
    expect(unused.map((m) => m.message)).toEqual([expect.stringContaining('page.unused')])
  })
})

describe('a translation file of the app', () => {
  it('is read by the check beside en.json: its keys count as used and need not be complete', async () => {
    expect(await rules('src/views/Clean.vue')).toEqual([])
    const [result] = await new ESLint({ cwd: root }).lintFiles(['src/locales/es.json'])
    expect(result.messages.map((m) => m.message)).toEqual([])
  })

  it('refuses a key that en.json does not have', async () => {
    const [result] = await new ESLint({ cwd: root }).lintFiles(['src/locales/pt.json'])
    expect(result.messages.map((m) => m.message).join()).toContain('page.typo')
  })

  it('counts the key of a sentence with markup as used', async () => {
    expect((await rules('src/views/Slots.vue')).filter((r) => r?.startsWith('@intlify'))).toEqual(
      [],
    )
  })
})

describe('the message files', () => {
  it('puts each file under its name', () => {
    put('src/locales/en/other.json', JSON.stringify({ a: { b: 'B' } }))
    expect(mergeLocales(root)).toEqual({
      other: { a: { b: 'B' } },
      page: { title: 'Title', unused: 'Never shown', account: 'Account {user}.' },
    })
    expect(JSON.parse(readFileSync(writeLocales(root), 'utf8')).other.a.b).toBe('B')
  })

  it('refuses a file name that is not camelCase', () => {
    put('src/locales/en/bad-name.json', '{}')
    expect(() => mergeLocales(root)).toThrow('camelCase')
    rmSync(join(root, 'src/locales/en/bad-name.json'))
  })
})
