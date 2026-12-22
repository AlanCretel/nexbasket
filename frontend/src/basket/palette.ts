/**
 * The look of a list: a symbol of the ui kit's catalogue (lucide names) and one of twelve colours, as nexnotes'
 * folders and nexdesign's. The server knows the same keys (`LIST_COLORS` in `backend/app/routers/lists.py`); a test
 * there reads this file and compares.
 */
import type { TFunction } from 'i18next'

import { hexOf, readableColor, type ColorChoice } from '../vendor/nexui'

/** The symbol of a list without one, or with a name the catalogue does not know. */
export const LIST_SYMBOL = 'shopping-cart'

export const LIST_COLORS = [
  { key: 'honey', hex: '#f2c14e' },
  { key: 'orange', hex: '#fb923c' },
  { key: 'red', hex: '#fb7185' },
  { key: 'berry', hex: '#e36fd8' },
  { key: 'violet', hex: '#a78bfa' },
  { key: 'blue', hex: '#60a5fa' },
  { key: 'sky', hex: '#38bdf8' },
  { key: 'teal', hex: '#2dd4bf' },
  { key: 'green', hex: '#4ade80' },
  { key: 'lime', hex: '#a3e635' },
  { key: 'gray', hex: '#9a9aa8' },
  { key: 'silver', hex: '#d4d4d8' },
] as const

const HEX = new Map<string, string>(LIST_COLORS.map((color) => [color.key, color.hex]))
/** The grounds a list's symbol stands on: the dark and the light page. */
const GROUNDS = ['#0b0b0f', '#ffffff']

/** The colour of a list as CSS, or undefined for none (then the colour of the text). An own colour is drawn so that
 *  it reads on the light and the dark page alike. */
export function colorOf(key: string | null | undefined): string | undefined {
  if (!key) return undefined
  const own = key.startsWith('#') ? hexOf(key) : null
  if (own) return readableColor(own, GROUNDS)
  return HEX.get(key)
}

/** The twelve as the fixed colours of the kit's `SymbolColorDialog`, named in the page's language. */
export function colorChoices(t: TFunction): ColorChoice[] {
  return LIST_COLORS.map((color) => ({ value: color.key, fill: color.hex, label: t(`lists.colors.${color.key}`) }))
}

/** Where this browser keeps the own colours used last, per account. */
export function recentColorsKey(account: number | null | undefined): string {
  return `nexbasket.list.colors.${account ?? 0}`
}

/** `l:<symbol>:<colour>` apart, or null for a food icon. */
export function symbolIcon(icon: string): { name: string; color: string } | null {
  if (!icon.startsWith('l:')) return null
  const [, name = '', color = ''] = icon.split(':')
  return { name, color }
}

export function symbolIconOf(name: string, color: string): string {
  return `l:${name}:${color}`
}
