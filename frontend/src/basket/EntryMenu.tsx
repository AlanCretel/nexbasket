/**
 * The menu of an entry, from the right mouse button on a tile or a row (a long press on a phone opens the same through
 * the browser's context menu event, the context menu key too): bought, edit, quantity and note (both open the details
 * at that field), favourite, move to another list, delete. "In andere Liste" turns the menu into the lists one may
 * write on, with a step back.
 */
import { ArrowRight, Check, ChevronLeft, ChevronRight, Hash, PenLine, StickyNote, Star, Trash2, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Menu, type MenuAnchor } from '../components/Menu'
import type { Entry, ListSummary } from './api'
import { view } from './engine'
import { favoriteOf, scoped, toggleFavorite, useFavorites } from './favorites'
import { ListMark } from './ui'
import { useLang } from './util'

export type SheetFocus = 'qty' | 'note'

function Item({ icon: Icon, label, onClick, danger = false, more = false, testId }: { icon: LucideIcon; label: string; onClick: () => void; danger?: boolean; more?: boolean; testId?: string }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} data-testid={testId} className={'nn-menu-item ' + (danger ? 'text-bad-500 not-disabled:hover:text-bad-500' : '')}>
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      {more && <ChevronRight className="h-4 w-4 shrink-0 text-mist-500" aria-hidden />}
    </button>
  )
}

export function EntryMenu({
  entry,
  anchor,
  listId,
  lists,
  onClose,
  onBought,
  onOpen,
  onMove,
  onRemove,
}: {
  entry: Entry
  anchor: MenuAnchor
  listId: number
  /** The other lists this account may write on. */
  lists: ListSummary[]
  onClose: () => void
  onBought: () => void
  onOpen: (focus?: SheetFocus) => void
  onMove: (target: ListSummary) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const lang = useLang()
  useFavorites()
  const [moving, setMoving] = useState(false)
  const label = view(entry, lang).label
  const mine = scoped(entry, listId)
  const starred = !!favoriteOf(mine)
  const pick = (step: () => void) => () => {
    onClose()
    step()
  }
  return (
    <Menu anchor={anchor} onClose={onClose} label={t('entryMenu.label', { name: label })} align="start" width={240} testId="entry-menu">
      {moving ? (
        <>
          <Item icon={ChevronLeft} label={t('entryMenu.back')} onClick={() => setMoving(false)} testId="entry-menu-back" />
          <div className="my-1 h-px bg-ink-700" role="separator" />
          {lists.map((list) => (
            <button key={list.id} type="button" role="menuitem" className="nn-menu-item" onClick={pick(() => onMove(list))} data-testid="entry-menu-target">
              <ListMark icon={list.icon} color={list.color} size={16} />
              <span className="min-w-0 flex-1 truncate text-left">{list.name}</span>
            </button>
          ))}
        </>
      ) : (
        <>
          <Item icon={Check} label={t('entryMenu.bought')} onClick={pick(onBought)} testId="entry-menu-bought" />
          <Item icon={PenLine} label={t('entryMenu.edit')} onClick={pick(() => onOpen())} testId="entry-menu-edit" />
          <Item icon={Hash} label={t('entryMenu.qty')} onClick={pick(() => onOpen('qty'))} testId="entry-menu-qty" />
          <Item icon={StickyNote} label={t('entryMenu.note')} onClick={pick(() => onOpen('note'))} testId="entry-menu-note" />
          <Item icon={Star} label={starred ? t('basket.unfavorite') : t('basket.favorite')} onClick={pick(() => void toggleFavorite(mine))} testId="entry-menu-favorite" />
          {lists.length > 0 && <Item icon={ArrowRight} label={t('entryMenu.move')} more onClick={() => {
            setMoving(true)
            window.requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="entry-menu-back"]')?.focus())
          }} testId="entry-menu-move" />}
          <div className="my-1 h-px bg-ink-700" role="separator" />
          <Item icon={Trash2} label={t('entryMenu.remove')} danger onClick={pick(onRemove)} testId="entry-menu-remove" />
        </>
      )}
    </Menu>
  )
}
