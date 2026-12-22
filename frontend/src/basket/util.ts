/** Helpers of the shopping pages that are no components. */
import i18next from 'i18next'
import { useTranslation } from 'react-i18next'

import type { Lang } from './engine'

export function useLang(): Lang {
  const { i18n } = useTranslation()
  return i18n.language?.startsWith('de') ? 'de' : 'en'
}

/** "gerade eben", "vor 5 Min.", "gestern" … in the reader's language. */
export function when(iso: string, lang: Lang): string {
  const then = new Date(iso).getTime()
  const seconds = Math.max(0, (Date.now() - then) / 1000)
  const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto', style: 'short' })
  if (seconds < 60) return i18next.t('basket.justNow', { lng: lang })
  if (seconds < 3600) return format.format(-Math.round(seconds / 60), 'minute')
  if (seconds < 86400) return format.format(-Math.round(seconds / 3600), 'hour')
  if (seconds < 86400 * 7) return format.format(-Math.round(seconds / 86400), 'day')
  return new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short' })
}

