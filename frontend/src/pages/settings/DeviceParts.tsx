/**
 * The iPhone and iPad app (the shared module geraete): the card "Geräte" under My account › Connections (place 1) with
 * what each device hears below it, the operator's switches under Server ›
 * Connections (G30), and the page `/app-connect` the app opens in the system's sign-in sheet. The operator's part for
 * one account stands in the dialog "Verwalten" of Server › Accounts (`AccountsTab.tsx`).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'

import { settingsApi, type ServerSettings } from '../../api/client'
import { Logo } from '../../components/Logo'
import { ThemeSwitcher } from '../../components/ThemeSwitcher'
import { useAuth } from '../../state/auth'
import { AppConnectPage, asListing, DevicePushCard, DevicesCard } from '../../vendor/nexgeraete'
import { Card, CheckboxRow, Notice } from '../../vendor/nexui'
import { DEVICES_BASE, SERVER_CONNECTIONS, deviceRequest } from './deviceRequest'

/** How often the page looks whether a device came, while there is none (the pairing happens on the phone). */
const LOOK_EVERY = 8000

/** Whether the account has a paired device: the card of notifications only stands where it has something to show
 * (its empty state would send the reader to this very page). */
function useHasDevices(): boolean {
  const [has, setHas] = useState(false)
  useEffect(() => {
    let stopped = false
    const look = () =>
      deviceRequest<unknown>(`${DEVICES_BASE}/app-devices`).then(
        (found) => {
          if (!stopped) setHas(asListing(found).devices.length > 0)
        },
        () => undefined,
      )
    void look()
    const timer = window.setInterval(() => void look(), LOOK_EVERY)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [])
  return has
}

/** My account › Connections: every paired iPhone, iPad and Mac with "iPhone oder iPad verbinden", then what each of
 * them hears ("Neues auf geteilten Listen"). */
export function ConnectionDevices() {
  const { i18n } = useTranslation()
  const { me } = useAuth()
  const hasDevices = useHasDevices()
  return (
    <>
      <DevicesCard
        request={deviceRequest}
        base={DEVICES_BASE}
        app="nexbasket"
        language={i18n.language}
        operator={me?.role === 'operator'}
        serverHref={SERVER_CONNECTIONS}
      />
      {hasDevices && <DevicePushCard request={deviceRequest} base={DEVICES_BASE} app="nexbasket" language={i18n.language} />}
    </>
  )
}

type Switch = 'app_enabled' | 'app_pairing_allowed'

/** Server › Connections: whether the app may sign in at all, and whether new devices may be paired (both on from
 * the start; the module reads them, G30). Saved at once, as every switch of the settings. */
export function AppSwitchesCard() {
  const { t } = useTranslation()
  const [values, setValues] = useState<ServerSettings | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    settingsApi.read().then(setValues, () => setFailed(true))
  }, [])
  const change = (name: Switch, on: boolean) => {
    setFailed(false)
    settingsApi.save({ [name]: on }).then(setValues, () => setFailed(true))
  }
  return (
    <Card icon="Smartphone" title={t('settings.appSwitches.title')} subtitle={t('settings.appSwitches.text')} testId="app-switches">
      <div className="flex flex-col gap-2">
        <CheckboxRow
          label={t('settings.appSwitches.app')}
          hint={t('settings.appSwitches.appHint')}
          checked={values?.app_enabled ?? true}
          disabled={!values}
          onChange={(on) => change('app_enabled', on)}
          testId="switch-app"
        />
        <CheckboxRow
          label={t('settings.appSwitches.pairing')}
          hint={t('settings.appSwitches.pairingHint')}
          checked={values?.app_pairing_allowed ?? true}
          disabled={!values || values.app_enabled === false}
          onChange={(on) => change('app_pairing_allowed', on)}
          testId="switch-pairing"
        />
        {failed && <Notice tone="danger">{t('settings.appSwitches.failed')}</Notice>}
      </div>
    </Card>
  )
}

function frame(card: ReactNode): ReactNode {
  return (
    <div className="nn-scroll flex min-h-dvh flex-col overflow-y-auto">
      <header className="flex items-center justify-between px-5 py-4">
        <Logo withWordmark />
        <ThemeSwitcher />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-[6vh] pb-10">{card}</main>
    </div>
  )
}

/** `/app-connect`: behind nexbasket's sign-in (`SignedIn` in `App.tsx` leads to it and back), the module asks
 * "nexbasket-App mit deinem Konto verbinden?". Nothing happens without the click. */
export function AppConnectRoute() {
  const { i18n } = useTranslation()
  const { me } = useAuth()
  const location = useLocation()
  return (
    <AppConnectPage
      request={deviceRequest}
      base={DEVICES_BASE}
      app="nexbasket"
      scheme="nexbasket"
      account={me ? { name: me.display_name || me.name, login: me.name } : null}
      language={i18n.language}
      search={location.search}
      frame={frame}
    />
  )
}
