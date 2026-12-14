import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineComponent, h } from 'vue'
import { ApiError } from '../src/api/client'
import { describeError } from '../src/state/error.state'
import { createPynApp } from '../src/index'
import { createMemoryHistory } from 'vue-router'
import {
  addLanguage,
  addNamespace,
  language,
  languages,
  setLanguage,
  startLanguage,
  translate,
  translationFiles,
  useT,
} from '../src/state/i18n.state'
import { renewOne } from '../src/state/my-locks.state'
import type { Translate } from '../src/types/i18n.types'
import { I18nT } from '../src/state/i18n-text.state'
import { useExtensionT } from '../src/state/extension-texts.state'
import { LANGUAGE_KEY, pickLanguage } from '../src/state/language.state'

afterEach(() => {
  localStorage.clear()
  language().value = 'en'
})

describe('the order of languages', () => {
  const available = ['en', 'es', 'pt-BR']

  it('takes the one kept on the device first', () => {
    expect(pickLanguage(available, 'es', ['pt-BR'])).toBe('es')
  })

  it('then the first browser language that has messages, by full tag or by its base', () => {
    expect(pickLanguage(available, null, ['fr', 'pt-BR', 'es'])).toBe('pt-BR')
    expect(pickLanguage(available, null, ['fr-CA', 'es-MX'])).toBe('es')
  })

  it('finds a base language for a kept regional one, and a regional one for a bare browser tag', () => {
    expect(pickLanguage(['en', 'es'], 'es-MX', [])).toBe('es')
    expect(pickLanguage(available, null, ['pt'])).toBe('pt-BR')
    expect(pickLanguage(available, null, ['PT-br'])).toBe('pt-BR')
  })

  it('then English, also when the kept one is gone', () => {
    expect(pickLanguage(available, 'de', ['fr'])).toBe('en')
    expect(pickLanguage(['en'], null, [])).toBe('en')
  })

  it('is worked out at the start, and sets the page language', () => {
    addLanguage('es', { errors: { tooManyAttempts: 'Demasiados intentos. Prueba en {wait}.' } })
    localStorage.setItem(LANGUAGE_KEY, 'es')
    startLanguage()
    expect(language().value).toBe('es')
    expect(document.documentElement.lang).toBe('es')
    expect(translate('errors.tooManyAttempts', { wait: 'x' })).toBe(
      'Demasiados intentos. Prueba en x.',
    )
    expect(translate('errors.repoNotFound')).toContain('does not exist')
    setLanguage('en')
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('en')
    setLanguage('xx')
    expect(language().value).toBe('en')
    expect(languages()).toEqual(['en', 'es'])
  })

  it('counts only the languages the app has messages for, not an extension’s', () => {
    createPynApp(
      { texts: { namespace: 'onlyfr', languages: { en: { a: 'A' }, fr: { a: 'Un' } } } },
      createMemoryHistory(),
    )
    startLanguage(['fr'])
    expect(languages()).not.toContain('fr')
    expect(language().value).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    localStorage.setItem(LANGUAGE_KEY, 'fr')
    startLanguage(['fr'])
    expect(language().value).toBe('en')
  })
})

describe('translation files of the app', () => {
  it('are named after a language, and en.json is the app’s own', () => {
    const tree = { errors: { repoNotFound: 'No existe.' } }
    expect(
      translationFiles({
        '../locales/en.json': {},
        '../locales/es.json': tree,
        '../locales/pt-BR.json': tree,
      }),
    ).toEqual({ es: tree, 'pt-BR': tree })
    expect(() => translationFiles({ '../locales/Spanish.json': tree })).toThrow('language')
  })

  it('add a language whose missing texts show in English', () => {
    addLanguage('pt-BR', { errors: { repoNotFound: 'Não existe.' } })
    language().value = 'pt-BR'
    expect(translate('errors.repoNotFound')).toBe('Não existe.')
    expect(translate('errors.userNotFound')).toBe('That account does not exist.')
    expect(languages()).toContain('pt-BR')
  })
})

describe('an extension’s texts', () => {
  const sample = (texts: unknown) => () => createPynApp({ texts } as never, createMemoryHistory())

  it('are read under its own name space, and fall back to English', () => {
    createPynApp(
      {
        texts: { namespace: 'cloud', languages: { en: { reports: { title: 'Reports' } }, fr: {} } },
      },
      createMemoryHistory(),
    )
    const { text } = useExtensionT()
    expect(text('cloud.reports.title')).toBe('Reports')
    language().value = 'fr'
    expect(text('cloud.reports.title')).toBe('Reports')
  })

  it('are refused for a name that is not a name space, one that clashes, or a bad language', () => {
    expect(sample({ namespace: 'Bad name', languages: {} })).toThrow('camelCase')
    expect(sample({ namespace: 'errors', languages: {} })).toThrow('already used')
    expect(sample({ namespace: 'cloud', languages: { 'not a tag': {} } })).toThrow('language tag')
    expect(sample({ namespace: 'cloud', languages: {}, extra: 1 })).toThrow('unknown field')
  })
})

describe('an extension’s messages are checked when the app is created', () => {
  const make =
    (en: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    () =>
      createPynApp(
        { texts: { namespace: 'checked', languages: { en, ...extra } } } as never,
        createMemoryHistory(),
      )

  it('names the message that cannot be compiled', () => {
    expect(make({ mail: { note: 'Write to hi@pynlab.cloud' } })).toThrow(
      /checked\.mail\.note.*\(en\)/,
    )
  })

  it('refuses a plural bar, which would drop the second half, and names the escape', () => {
    expect(make({ sale: 'Save 50% | now' })).toThrow(/checked\.sale.*\{'\|'\}/)
  })

  it('refuses a language other than en when its message is bad, naming the language', () => {
    expect(make({ a: 'A' }, { fr: { a: 'x @' } })).toThrow(/checked\.a" \(fr\)/)
  })

  it('requires English, which every other language falls back to', () => {
    expect(make({}, {}).bind(null)).not.toThrow()
    const noEn = () =>
      createPynApp(
        { texts: { namespace: 'noen', languages: { es: { a: 'A' } } } } as never,
        createMemoryHistory(),
      )
    expect(noEn).toThrow('needs an "en" tree')
  })

  it('refuses a value that is not a text or a group', () => {
    expect(make({ count: 3 })).toThrow('must be a text')
  })

  it('accepts escapes, placeholders and markup characters, and shows a missing value as its name', () => {
    make({ ok: "Save 50% {'|'} now, {'@'}, <b> and {x}", plain: 'use {x}' })()
    const { text } = useExtensionT()
    expect(text('checked.ok', { x: 'it' })).toBe('Save 50% | now, @, <b> and it')
    expect(text('checked.plain')).toBe('use {x}')
  })
})

describe('what the library’s guide asks for', () => {
  it('gives useT the library’s names: t, n and locale', () => {
    const { t, n, locale } = useT()
    expect(typeof t).toBe('function')
    expect(n(1234.5)).toBe('1,234.5')
    expect(locale.value).toBe('en')
    language().value = 'es'
    expect(n(1234.5, { maximumFractionDigits: 0 })).toBe('1235')
  })

  it('shows markup in a sentence with I18nT, bound to the app’s own messages', () => {
    const w = mount(
      defineComponent({
        render: () =>
          h(
            I18nT,
            { keypath: 'errors.lockHeldBy', tag: 'p', named: {} },
            { owner: () => h('strong', 'carol') },
          ),
      }),
    )
    expect(w.html()).toContain('<strong>carol</strong>')
    expect(w.element.textContent).toBe('carol holds the lock on this file.')
  })

  it('does not warn about HTML in a message, and never puts a message in as HTML', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    addNamespace('markup', { en: { path: 'Take one with "pyn lock <path>".' } })
    expect((translate as unknown as (k: string) => string)('markup.path')).toContain('<path>')
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)],
      )
    const sources = files('src').filter(
      (f) => /\.(vue|ts)$/.test(f) && !f.endsWith('schema.gen.ts'),
    )
    for (const f of sources)
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/v-html|innerHTML|insertAdjacentHTML/)
  })
})

describe('text made in src/state', () => {
  it('takes t as its last argument and calls it with a literal key', async () => {
    const fake = ((key: string) => `<${key}>`) as unknown as Translate
    expect(await renewOne('a', async () => ({ at_limit: [{ path: 'a' }] }), fake)).toBe(
      '<locks.leaseLimit>',
    )
  })
})

describe('server errors', () => {
  it('never take a message from Object.prototype', () => {
    expect(describeError(new ApiError(400, 'toString', 'The server says so.'))).toBe(
      'The server says so.',
    )
    expect(describeError(new ApiError(400, 'constructor', 'Raw.'))).toBe('Raw.')
  })

  it('are worded in src/state: the error class in src/api imports nothing of it', () => {
    expect(readFileSync('src/api/client.ts', 'utf8')).not.toMatch(/from '\.\.\/(state|types)\//)
  })

  it('show the message of the code', () => {
    const e = new ApiError(404, 'repo_not_found', 'Not found.')
    expect(describeError(e)).toBe('That repository does not exist, or you have no role in it.')
    expect(describeError(e, (key) => `<${key}>`)).toBe('<errors.repoNotFound>')
  })

  it('show the server’s own text for a code with no message yet', () => {
    expect(describeError(new ApiError(400, 'brand_new_code', 'The server says so.'))).toBe(
      'The server says so.',
    )
  })

  it('fill the placeholders', () => {
    expect(describeError(new ApiError(429, 'too_many_attempts', 'x', 30))).toMatch(
      /^Too many attempts\. Try again in /,
    )
    expect(describeError(new Error('offline'))).toBe('Could not reach pyn-server: offline')
  })
})
