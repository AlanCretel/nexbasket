/**
 * My account › Notifications (plan "Einstellungen"): the kit's first card "Auf welchem Weg" (`NotifyWays`) with the
 * two ways nexbasket has, the mail (the account's address, changed under Profile) and the app on the iPhone and iPad
 * (connected under Connections, where each device also says what it hears), then the module teilen's switch of the
 * mail when somebody shares a list: on until switched off, kept at the account (`PUT /api/me/share-mail`).
 */
import { Share2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { ApiError, authApi, type Me } from '../../api/client'
import { useAuth } from '../../state/auth'
import { ShareMailRow, useShareTexts } from '../../vendor/nexteilen'
import { Box, Button, Card, NotifyWays, useNexuiTexts } from '../../vendor/nexui'
import type { Trouble } from './actions'
import { areaPath } from './areas'
import { Outcome } from './Outcome'

export function NotificationsArea() {
  const { t } = useTranslation()
  const kit = useNexuiTexts()
  const navigate = useNavigate()
  const { me } = useAuth()
  if (!me) return null
  const toProfile = () => navigate(areaPath('profile'))
  return (
    <>
      <NotifyWays
        mail={me.email ? { address: me.email, confirmed: me.email_confirmed !== false, onChange: toProfile } : undefined}
        devices={{ onOpen: () => navigate(areaPath('connections')) }}
      >
        {!me.email && (
          <Box
            title={kit.notifyMail}
            hint={t('settings.notifications.noAddress')}
            actions={
              <Button kind="secondary" size="sm" icon="UserPen" onClick={toProfile} testId="notify-mail-change">
                {kit.notifyChangeInProfile}
              </Button>
            }
            testId="notify-mail-none"
          />
        )}
      </NotifyWays>
      <ShareMailCard me={me} />
    </>
  )
}

/** Shown at once, saved with the account; a refusal puts the choice back. */
function ShareMailCard({ me }: { me: Me }) {
  const { t } = useTranslation()
  const texts = useShareTexts()
  const { setMe } = useAuth()
  const [problem, setProblem] = useState<Trouble>(null)
  const change = (on: boolean) => {
    setProblem(null)
    setMe({ ...me, share_mail: on })
    authApi.shareMail(on).then(setMe, (error: unknown) => {
      setMe(me)
      setProblem(error instanceof ApiError ? error : 'internal_error')
    })
  }
  const hint = !me.mail_server ? t('settings.notifications.shareMailNoServer') : !me.email ? t('settings.notifications.shareMailNoAddress') : undefined
  return (
    <Card id="sharing" icon={Share2} title={texts.terms.sharing}>
      <ShareMailRow checked={me.share_mail !== false} hint={hint} onChange={change} />
      <Outcome problem={problem} testId="share-mail-problem" />
    </Card>
  )
}
