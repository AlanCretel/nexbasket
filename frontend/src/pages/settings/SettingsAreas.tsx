/**
 * What each area of the settings shows, in the order of the plan "Einstellungen": only cards. The cards stay in their
 * files (`AccountTab`, `AppearanceArea`, `NotificationsArea`, `GeneralCards`, `SignInArea`, `MailArea`, `StorageArea`,
 * `AccountsTab`, `LogCard`, `AboutArea`); an area only picks them.
 */
import { CatalogArea } from '../../basket/CatalogPage'
import { AboutArea } from './AboutArea'
import { AccountsTab } from './AccountsTab'
import { AccountTab } from './AccountTab'
import { AppearanceArea } from './AppearanceArea'
import type { AreaSlug } from './areas'
import { AppSwitchesCard, ConnectionDevices } from './DeviceParts'
import { LanguagesCard } from './GeneralCards'
import { LogCard } from './LogCard'
import { MailArea } from './MailArea'
import { NotificationsArea } from './NotificationsArea'
import { SignInArea } from './SignInArea'
import { StorageArea } from './StorageArea'

export function AreaContent({ area }: { area: AreaSlug }) {
  switch (area) {
    case 'profile':
    case 'security':
      return <AccountTab part={area} />
    case 'appearance':
      return <AppearanceArea />
    case 'notifications':
      return <NotificationsArea />
    case 'catalog':
      return <CatalogArea />
    case 'connections':
      return <ConnectionDevices />
    case 'server-connections':
      return <AppSwitchesCard />
    case 'general':
      return <LanguagesCard />
    case 'sign-in':
      return <SignInArea />
    case 'mail':
      return <MailArea />
    case 'storage':
      return <StorageArea />
    case 'accounts':
      return <AccountsTab />
    case 'log':
      return <LogCard />
    case 'about':
      return <AboutArea />
  }
}
