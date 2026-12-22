/**
 * The menu of a list, as the folders' menu in nexdesign and nexnotes: from the "…" beside it or the right mouse
 * button (a long press on a phone opens the same through the browser's context menu event). Open, rename, symbol and
 * colour, share for the owner, who also deletes; a member leaves. `useListMenu` gives `open(list, anchor)` and the node to render.
 */
import { BarChart3, ExternalLink, LogOut, Palette, PenLine, Trash2, UserPlus, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { Menu, type MenuAnchor } from '../components/Menu'
import { useAuth } from '../state/auth'
import { useShareTexts } from '../vendor/nexteilen'
import { SymbolColorDialog } from '../vendor/nexui'
import { basketApi, type ListSummary } from './api'
import { ListDialog } from './ListDialog'
import { colorChoices, LIST_SYMBOL, recentColorsKey } from './palette'
import { LeaveList, ShareList } from './Share'
import { reloadLists, useLists } from './store'

// The menu is a hook (it keeps its dialogs); its entries are a component of this file only.
// eslint-disable-next-line react-refresh/only-export-components
function Item({ icon: Icon, label, onClick, danger = false, testId }: { icon: LucideIcon; label: string; onClick: () => void; danger?: boolean; testId?: string }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} data-testid={testId} className={'nn-menu-item ' + (danger ? 'text-bad-500 not-disabled:hover:text-bad-500' : '')}>
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
      {label}
    </button>
  )
}

type Open = 'rename' | 'look' | 'share' | 'leave'

export function useListMenu(): { open: (list: ListSummary, anchor: MenuAnchor) => void; node: ReactNode } {
  const { t } = useTranslation()
  const { terms } = useShareTexts()
  const { me } = useAuth()
  const navigate = useNavigate()
  const lists = useLists()
  const [menu, setMenu] = useState<{ id: number; anchor: MenuAnchor } | null>(null)
  const [dialog, setDialog] = useState<{ id: number; kind: Open } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  // Always the list as the store has it now (a rename or a new member shows at once).
  const find = (id: number) => lists?.find((list) => list.id === id)
  const shown = menu ? find(menu.id) : undefined
  const target = dialog ? find(dialog.id) : undefined
  const pick = (step: () => void) => () => {
    setMenu(null)
    step()
  }
  const close = () => {
    setDialog(null)
    setProblem('')
    setBusy(false)
  }

  const remove = async (list: ListSummary) => {
    if (!window.confirm(t('basket.deleteAsk', { name: list.name }))) return
    await basketApi.deleteList(list.id)
    await reloadLists()
    if (window.location.pathname === `/l/${list.id}`) navigate('/', { replace: true })
  }

  const node = (
    <>
      {menu && shown && (
        <Menu anchor={menu.anchor} onClose={() => setMenu(null)} label={t('lists.menu', { name: shown.name })} width={230} testId="list-menu">
          <Item icon={ExternalLink} label={t('lists.open')} onClick={pick(() => navigate(`/l/${shown.id}`))} testId="list-menu-open" />
          {shown.role === 'owner' && (
            <>
              <Item icon={PenLine} label={t('lists.rename')} onClick={pick(() => setDialog({ id: shown.id, kind: 'rename' }))} testId="list-menu-rename" />
              <Item icon={Palette} label={t('lists.look')} onClick={pick(() => setDialog({ id: shown.id, kind: 'look' }))} testId="list-menu-look" />
            </>
          )}
          <Item icon={BarChart3} label={t('stats.title')} onClick={pick(() => navigate(`/l/${shown.id}/stats`))} testId="list-menu-stats" />
          {shown.role === 'owner' ? (
            <>
              <Item icon={UserPlus} label={terms.shareMenu} onClick={pick(() => setDialog({ id: shown.id, kind: 'share' }))} testId="list-menu-share" />
              <Item icon={Trash2} label={t('basket.deleteList')} danger onClick={pick(() => void remove(shown))} testId="list-menu-delete" />
            </>
          ) : (
            <Item icon={LogOut} label={terms.leaveMenu} danger onClick={pick(() => setDialog({ id: shown.id, kind: 'leave' }))} testId="list-menu-leave" />
          )}
        </Menu>
      )}
      {dialog?.kind === 'rename' && target && (
        <ListDialog
          list={target}
          onClose={close}
          onSaved={() => {
            close()
            void reloadLists()
          }}
          onDeleted={() => {
            close()
            if (window.location.pathname === `/l/${target.id}`) navigate('/', { replace: true })
          }}
        />
      )}
      {dialog?.kind === 'look' && target && (
        <SymbolColorDialog
          value={{ symbol: target.icon || LIST_SYMBOL, color: target.color }}
          colors={colorChoices(t)}
          none
          recentKey={recentColorsKey(me?.id)}
          name={target.name}
          fallback={LIST_SYMBOL}
          busy={busy}
          error={problem || undefined}
          onSave={(look) => {
            setBusy(true)
            basketApi.patchList(target.id, { icon: look.symbol, color: look.color }).then(
              () => {
                void reloadLists()
                close()
              },
              () => {
                setProblem(t('basket.error'))
                setBusy(false)
              },
            )
          }}
          onClose={close}
          testId="list-look"
        />
      )}
      {dialog?.kind === 'share' && target && <ShareList list={target} onClose={close} />}
      {dialog?.kind === 'leave' && target && <LeaveList list={target} onClose={close} />}
    </>
  )
  return { open: (list, anchor) => setMenu({ id: list.id, anchor }), node }
}
