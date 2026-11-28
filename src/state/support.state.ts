import type { InjectionKey } from 'vue'
import type { SupportOption } from '@avalon-initiative/pyn-common-ui'
import kofiQr from '../assets/support/kofi-qr.png'

/** The project's own support page; fixed so every install points back to it. */
export const SUPPORT_URL = 'https://ko-fi.com/pynlab'

export const supportOptions: SupportOption[] = [
  {
    label: 'Support us on Ko-fi',
    href: SUPPORT_URL,
    qrSrc: kofiQr,
    qrAlt: 'QR code for the pyn Ko-fi page',
    color: '#72a4f2',
    icon: 'coffee',
  },
]

/** Provided as false when the host turned the footer support button off. */
export const hostSupportKey: InjectionKey<boolean> = Symbol('pyn-host-support')
