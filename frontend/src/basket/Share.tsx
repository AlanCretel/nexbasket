/**
 * Sharing a list (module teilen): the module's dialog "Teilen" for its owner, and "Verlassen …" for whoever it is
 * shared with, asked with the module's words. Both talk to `/api/sharing` through the app's client; who has the list
 * then comes with `/api/lists` as before.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { ApiError } from '../api/client'
import { problemText } from '../lib/errors'
import { useAuth } from '../state/auth'
import { ShareDialog, fillShare, useShareTexts } from '../vendor/nexteilen'
import { ConfirmDialog } from '../vendor/nexui'
import { LIST_KIND, leaveList, shareRequest, type ListSummary } from './api'
import { reloadLists } from './store'

type Named = Pick<ListSummary, 'id' | 'name'>

export function ShareList({ list, onClose, onChange }: { list: Named; onClose: () => void; onChange?: () => void }) {
  return (
    <ShareDialog
      kind={LIST_KIND}
      id={list.id}
      name={list.name}
      request={shareRequest}
      onClose={onClose}
      onChange={() => {
        void reloadLists()
        onChange?.()
      }}
    />
  )
}

export function LeaveList({ list, onClose }: { list: Named; onClose: () => void }) {
  const { t } = useTranslation()
  const texts = useShareTexts()
  const { me } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const leave = async () => {
    if (!me) return
    setBusy(true)
    setProblem('')
    try {
      await leaveList(list.id, me.id)
    } catch (error) {
      // The module's own codes in its words, everything else as anywhere in the app.
      setProblem((error instanceof ApiError && (texts.error as Record<string, string>)[error.code]) || problemText(error))
      setBusy(false)
      return
    }
    void reloadLists()
    onClose()
    // The list or its statistics are open: they are nobody's to see any more here.
    if (/^\/l\/(\d+)(\/|$)/.exec(window.location.pathname)?.[1] === String(list.id)) navigate('/', { replace: true })
  }
  return (
    <ConfirmDialog
      title={fillShare(texts.leaveAsk, { name: list.name })}
      text={texts.leaveText}
      confirm={{ label: texts.leave, kind: 'danger', icon: 'LogOut' }}
      cancel={texts.cancel}
      closeLabel={t('common.close')}
      busy={busy}
      error={problem || undefined}
      onConfirm={() => void leave()}
      onCancel={onClose}
      testId="leave-list"
    />
  )
}
