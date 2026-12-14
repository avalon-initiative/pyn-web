import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import type { Composer } from 'vue-i18n'
import type { Ref } from 'vue'
import { followPynLocale } from '@avalon-initiative/pyn-common-ui'
import en from '../locales/en.json'
import type { MessageTree, Translate } from '../types/i18n.types'
import { keepLanguage, keptLanguage, pickLanguage } from './language.state'

let composer: Composer | undefined

// A private instance of the app, apart from the library's own; created on first use.
function instance(): Composer {
  if (composer) return composer
  const own = createI18n({
    legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
    messages: { en: structuredClone(en) },
    missingWarn: false,
    fallbackWarn: false,
  }).global as unknown as Composer
  composer = own
  return own
}

/** Translates a key of the app's messages in the language in use. */
export const translate: Translate = ((key: string, ...rest: unknown[]) =>
  (instance().t as (...a: unknown[]) => string)(key, ...rest)) as Translate

/** The language in use. */
export function language(): Ref<string> {
  return instance().locale as Ref<string>
}

/** The languages that have messages; a setting for the choice is shown only when there is more than one. */
export function languages(): string[] {
  return [...instance().availableLocales]
}

/** Switches the language and keeps the choice on this device. */
export function setLanguage(next: string): void {
  if (!instance().availableLocales.includes(next)) return
  instance().locale.value = next
  keepLanguage(next)
}

/** Adds the texts of an extension under its own name space, one tree per language. */
export function addNamespace(namespace: string, byLanguage: Record<string, MessageTree>): void {
  for (const [lang, tree] of Object.entries(byLanguage))
    instance().mergeLocaleMessage(lang, { [namespace]: tree } as Record<string, never>)
}

/** Works out the language once, after every language is added, then follows it: the page's `lang` and the library's own texts and dates. */
export function startLanguage(): void {
  const lang = language()
  lang.value = pickLanguage(languages(), keptLanguage(), navigator.languages ?? [])
  watch(lang, (next) => (document.documentElement.lang = next), { immediate: true })
  followPynLocale(() => lang.value)
}

/** The translate function and the language in use; call `t` in a template or a `computed`, never once in setup. */
export function useT(): { t: Translate; language: Ref<string> } {
  return { t: translate, language: language() }
}

/** For an extension's own texts: any key, such as `cloud.plans.title`; named `text` so that this repo's key check leaves the extension's keys alone. */
export function useExtensionT(): {
  text: (key: string, named?: Record<string, unknown>) => string
  language: Ref<string>
} {
  return {
    text: translate as unknown as (key: string, named?: Record<string, unknown>) => string,
    language: language(),
  }
}
