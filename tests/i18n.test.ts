import { afterEach, describe, expect, it } from 'vitest'
import { ApiError, describeError } from '../src/api/client'
import { createPynApp } from '../src/index'
import { createMemoryHistory } from 'vue-router'
import {
  addNamespace,
  language,
  languages,
  setLanguage,
  startLanguage,
  translate,
} from '../src/state/i18n.state'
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

  it('then English, also when the kept one is gone', () => {
    expect(pickLanguage(available, 'de', ['fr'])).toBe('en')
    expect(pickLanguage(['en'], null, [])).toBe('en')
  })

  it('is worked out at the start, and sets the page language', () => {
    addNamespace('sample', { en: { a: 'A' }, es: { a: 'Uno' } })
    localStorage.setItem(LANGUAGE_KEY, 'es')
    startLanguage()
    expect(language().value).toBe('es')
    expect(document.documentElement.lang).toBe('es')
    expect(translate('errors.tooManyAttempts', { wait: 'x' })).toContain('Too many attempts')
    setLanguage('en')
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe('en')
    setLanguage('xx')
    expect(language().value).toBe('en')
    expect(languages()).toContain('es')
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

describe('server errors', () => {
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
