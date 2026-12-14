import { defineComponent, h } from 'vue'
import type { PropType, VNodeChild } from 'vue'
import type { MessageKey, Named } from '../types/i18n.types'
import { useT } from './i18n.state'

/* eslint-disable @intlify/vue-i18n/no-dynamic-keys -- the key is the caller's own literal */
const OPEN = '\u0001'
const CLOSE = '\u0002'
const MARK = new RegExp(`${OPEN}(\\w+)${CLOSE}`)

/** One message with marked parts, as the library's `PynI18nT` but bound to the app's own messages: each slot fills the placeholder of its name. */
export const I18nT = defineComponent({
  name: 'I18nT',
  props: {
    keypath: { type: String as PropType<MessageKey>, required: true },
    named: { type: Object as PropType<Named>, default: undefined },
    plural: { type: Number, default: undefined },
    tag: { type: String, default: undefined },
  },
  setup(props, { slots }) {
    const { t } = useT()
    return () => {
      const marks = Object.fromEntries(
        Object.keys(slots).map((name) => [name, `${OPEN}${name}${CLOSE}`]),
      )
      const named = { ...props.named, ...marks }
      const text =
        props.plural === undefined ? t(props.keypath, named) : t(props.keypath, named, props.plural)
      const children: VNodeChild[] = text
        .split(MARK)
        .map((part, i) => (i % 2 ? slots[part]?.() : part))
      return props.tag ? h(props.tag, children) : children
    }
  },
})
