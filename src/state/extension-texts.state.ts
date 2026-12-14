import { createI18n } from 'vue-i18n'
import type { Composer } from 'vue-i18n'
import type { Ref } from 'vue'
import type { ExtensionTexts } from '../types/extension.types'
import type { TextFn } from '../types/messages.types'
import { formatNumber, language, placeholdersOf, translate } from './i18n.state'
import { hasPluralBar, leaves, placeholders } from './messages.state'

/** Refuses a texts object without `en`, and a message that would throw, lose half or show wrongly; names the language and key. */
export function checkMessages({ namespace, languages }: ExtensionTexts): void {
  if (!languages?.en || typeof languages.en !== 'object')
    throw new Error(
      `texts "${namespace}" needs an "en" tree: it is the language every other one falls back to`,
    )
  for (const [lang, tree] of Object.entries(languages)) {
    const scratch = createI18n({
      legacy: false,
      locale: lang,
      messages: { [lang]: { [namespace]: tree } },
      missingWarn: false,
      fallbackWarn: false,
      warnHtmlMessage: false,
    }).global as unknown as Composer
    for (const [key, message] of leaves(tree)) {
      const where = `texts "${namespace}.${key}" (${lang})`
      if (hasPluralBar(message))
        throw new Error(`${where}: a "|" starts a plural form; write {'|'} to show the bar`)
      const values = Object.fromEntries(placeholders(message).map((name) => [name, name]))
      try {
        // eslint-disable-next-line @intlify/vue-i18n/no-dynamic-keys -- an extension's own keys
        scratch.t(`${namespace}.${key}`, values)
      } catch (e) {
        const reason = String(e instanceof Error ? e.message : e).split('\n')[0]
        throw new Error(`${where}: ${reason}`, { cause: e })
      }
    }
  }
}

/** Translates an extension's key; a placeholder left without a value shows as `{name}`, not as nothing. */
const text: TextFn = (key, named) =>
  (translate as unknown as TextFn)(key, {
    ...Object.fromEntries(placeholdersOf(key).map((name) => [name, `{${name}}`])),
    ...named,
  })

/** For an extension's own texts: any key, such as `cloud.reports.title`; named `text` so that this repo's key check leaves the extension's keys alone. */
export function useExtensionT(): {
  text: TextFn
  n: typeof formatNumber
  locale: Ref<string>
} {
  return { text, n: formatNumber, locale: language() }
}
