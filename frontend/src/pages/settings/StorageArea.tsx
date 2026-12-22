/**
 * Server › Storage and backups: the cards "Speicher" and "Sicherung" of the shared module sicherung
 * (`vendor/nexsicherung`) over its routes (`/api/server/storage`). nexbasket hands the module its sentence of what a
 * backup holds (accounts, lists with their entries, learned words), the count of an entry (accounts, lists,
 * entries) and its way of writing a moment (the reader's
 * own time, as everywhere in nexbasket).
 */
import { useTranslation } from 'react-i18next'

import { tabId } from '../../api/client'
import { useAuth } from '../../state/auth'
import { BackupCard, StorageCard } from '../../vendor/nexsicherung/StorageArea'
import { makeSicherungApi, type Entry } from '../../vendor/nexsicherung/sicherung'
import { formatMoment, languageOf } from '../../vendor/nexui'

/** nexbasket's own client for the module: every request names its tab (changes are refused without it). */
const api = makeSicherungApi((path, init) => {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  headers.set('X-Nexbasket-Client', tabId())
  return fetch(path, { ...init, headers })
}, '/api/server/storage')

const number = (value: unknown) => (typeof value === 'number' ? value : 0)

export function StorageArea() {
  const { t, i18n } = useTranslation()
  const { me } = useAuth()
  const facts = (entry: Entry) => (entry.facts && 'accounts' in entry.facts ? t('server.countAccounts', { count: number(entry.facts.accounts) }) : null)
  const props = {
    app: 'nexbasket',
    things: t('settings.things'),
    holds: t('server.backupHolds'),
    api,
    password: me?.sign_in === 'password',
    facts,
    language: languageOf(i18n.language),
    when: (iso: string, language: string) => formatMoment(iso, language),
  }
  return (
    <>
      <StorageCard {...props} />
      <BackupCard {...props} />
    </>
  )
}
