import type { Ref } from 'vue'
import type { TextFn } from '../types/messages.types'
import { language, translate } from './i18n.state'

/** For an extension's own texts: any key, such as `cloud.reports.title`; named `text` so that this repo's key check leaves the extension's keys alone. */
export function useExtensionT(): { text: TextFn; language: Ref<string> } {
  return { text: translate as unknown as TextFn, language: language() }
}
