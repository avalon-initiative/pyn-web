import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import type { Composer } from 'vue-i18n'
import type { Ref } from 'vue'
import { addPynMessages, followPynLocale } from '@avalon-initiative/pyn-common-ui'
import en from '../locales/en.json'
import type { Translate } from '../types/i18n.types'
import type { MessageTree } from '../types/messages.types'
import { leaves, placeholders } from './messages.state'
import { isLanguageTag, keepLanguage, keptLanguage, pickLanguage } from './language.state'

let composer: Composer | undefined
// The languages the app itself has messages for; an extension's texts never add one.
const appLanguages = new Set(['en'])
const named = new Map<string, string[]>()

// `src/locales/<language>.json` is a translation of `en.json`: any key may be left out.
const translations = import.meta.glob<MessageTree>('../locales/*.json', {
  eager: true,
  import: 'default',
})

/** The languages named by translation files, such as `../locales/es.json`; `en` is the app's own file. */
export function translationFiles(files: Record<string, MessageTree>): Record<string, MessageTree> {
  const found: Record<string, MessageTree> = {}
  for (const [path, tree] of Object.entries(files)) {
    const lang = /([^/]+)\.json$/.exec(path)?.[1] ?? ''
    if (lang === 'en') continue
    if (!isLanguageTag(lang))
      throw new Error(`${path}: name the file after a language, such as es.json`)
    found[lang] = tree
  }
  return found
}

// A private instance of the app, apart from the library's; created on first use.
function instance(): Composer {
  if (composer) return composer
  const own = createI18n({
    legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
    messages: { en: structuredClone(en) },
    missingWarn: false,
    fallbackWarn: false,
    // No message is ever put in as HTML, so `<path>` in a text is only text.
    warnHtmlMessage: false,
  }).global as unknown as Composer
  composer = own
  // The library's list chip says "Internal"; the rest says "Team only".
  addPynMessages('en', { issueList: { internal: own.t('issueViews.teamOnly') } })
  for (const [lang, tree] of Object.entries(translationFiles(translations))) addLanguage(lang, tree)
  return own
}

/** Adds a translation of the app's own messages; any key may be left out and shows in English. */
export function addLanguage(lang: string, tree: MessageTree): void {
  instance().mergeLocaleMessage(lang, tree as Record<string, never>)
  appLanguages.add(lang)
}

/** Translates a key of the app's messages in the language in use. */
export const translate: Translate = ((key: string, ...rest: unknown[]) =>
  (instance().t as (...a: unknown[]) => string)(key, ...rest)) as Translate

/** The language in use. */
export function language(): Ref<string> {
  return instance().locale as Ref<string>
}

/** The languages the app has messages for; a setting for the choice is shown only when there is more than one. */
export function languages(): string[] {
  instance()
  return [...appLanguages]
}

/** Switches the language and keeps the choice on this device. */
export function setLanguage(next: string): void {
  if (!languages().includes(next)) return
  language().value = next
  keepLanguage(next)
}

/** Adds the texts of an extension under its own name space, one tree per language. */
export function addNamespace(namespace: string, byLanguage: Record<string, MessageTree>): void {
  for (const [lang, tree] of Object.entries(byLanguage)) {
    instance().mergeLocaleMessage(lang, { [namespace]: tree } as Record<string, never>)
    for (const [key, message] of leaves(tree))
      named.set(`${namespace}.${key}`, [
        ...new Set([...(named.get(`${namespace}.${key}`) ?? []), ...placeholders(message)]),
      ])
  }
}

/** The placeholders an extension's message names, in any language. */
export const placeholdersOf = (key: string): string[] => named.get(key) ?? []

/** Works out the language once, after every language is added, then follows it: the page's `lang` and the library's own texts and dates. */
export function startLanguage(browser: readonly string[] = navigator.languages ?? []): void {
  const lang = language()
  lang.value = pickLanguage(languages(), keptLanguage(), browser)
  watch(lang, (next) => (document.documentElement.lang = next), { immediate: true })
  followPynLocale(() => lang.value)
}

/** Formats a number in the language in use. */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language().value, options).format(value)
}

/** The translate function, the number format and the language in use; call `t` in a template or a `computed`, never once in setup. */
export function useT(): { t: Translate; n: typeof formatNumber; locale: Ref<string> } {
  return { t: translate, n: formatNumber, locale: language() }
}
