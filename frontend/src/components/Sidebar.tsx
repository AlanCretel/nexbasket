/**
 * The sidebar, like nexnotes: the mark with the name at the top, then "Neue Liste", the lists "MEINE LISTEN" and
 * "MIT MIR GETEILT" with their open entries, "Statistik" over every list, and the account with the gear to the settings at the
 * bottom. On a phone it slides in behind the menu button (`AppShell`).
 */
import { BarChart3, MoreHorizontal, Plus, Settings } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useNavigate } from 'react-router-dom'

import type { ListSummary } from '../basket/api'
import { ListDialog } from '../basket/ListDialog'
import { useListMenu } from '../basket/ListMenu'
import { reloadLists, useLists } from '../basket/store'
import { ListMark } from '../basket/ui'
import { useAuth } from '../state/auth'
import { useShareTexts } from '../vendor/nexteilen'
import { Avatar } from './Avatar'
import type { MenuAnchor } from './Menu'
import { Logo } from './Logo'

const ENTRY = 'flex items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-sm transition-colors '
const entryLook = ({ isActive }: { isActive: boolean }) => ENTRY + (isActive ? 'nn-chosen' : 'text-mist-300 hover:bg-ink-800 hover:text-mist-100')
/** The heading of a list: 11 px, semibold, in capitals (design system "Schrift"). */
const HEADING = 'm-0 px-2 pt-3 pb-1 text-[11px] font-semibold tracking-[0.07em] uppercase text-mist-500'

function ListEntry({ list, onNavigate, onMenu }: { list: ListSummary; onNavigate?: () => void; onMenu: (list: ListSummary, anchor: MenuAnchor) => void }) {
  const { t } = useTranslation()
  return (
    <div
      className="group relative flex items-center"
      onContextMenu={(event) => {
        event.preventDefault()
        onMenu(list, { x: event.clientX, y: event.clientY })
      }}
    >
      <NavLink to={`/l/${list.id}`} onClick={onNavigate} className={(state) => entryLook(state) + ' min-w-0 flex-1 pr-9'} data-testid="sidebar-list">
        <ListMark icon={list.icon} color={list.color} size={16} />
        <span className="min-w-0 flex-1 truncate">{list.name}</span>
        {list.new > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-accent-500" aria-hidden />}
        {list.open > 0 && <span className="shrink-0 text-xs tabular-nums text-mist-500 group-focus-within:invisible group-hover:invisible pointer-coarse:invisible">{list.open}</span>}
      </NavLink>
      <button
        type="button"
        aria-label={t('lists.menu', { name: list.name })}
        title={t('lists.menu', { name: list.name })}
        onClick={(event) => onMenu(list, event.currentTarget.parentElement as HTMLElement)}
        className="absolute right-1.5 hidden rounded p-1 text-mist-400 group-focus-within:block group-hover:block hover:bg-ink-700 hover:text-mist-100 pointer-coarse:block"
        data-testid="sidebar-list-more"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
    </div>
  )
}

export function Sidebar({ onNavigate, width = 248 }: { onNavigate?: () => void; width?: number }) {
  const { t } = useTranslation()
  const { terms } = useShareTexts()
  const { me } = useAuth()
  const navigate = useNavigate()
  const lists = useLists()
  const [creating, setCreating] = useState(false)
  const menu = useListMenu()
  const shown = me?.display_name || me?.name || ''
  const own = lists?.filter((list) => list.role === 'owner') ?? []
  const shared = lists?.filter((list) => list.role !== 'owner') ?? []
  return (
    <nav aria-label={t('app.mainMenu')} style={{ width }} className="flex h-full flex-col border-r border-ink-700 bg-ink-900">
      <div className="px-4 pt-4 pb-3">
        <NavLink to="/" onClick={onNavigate} aria-label={t('app.home')} className="inline-flex">
          <Logo size={28} withWordmark />
        </NavLink>
      </div>
      <div className="px-2.5 pb-2">
        <button type="button" className="nn-btn nn-btn-accent w-full" onClick={() => setCreating(true)} data-testid="sidebar-new-list">
          <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden />
          {t('lists.new')}
        </button>
      </div>
      <div className="nn-scroll min-h-0 flex-1 overflow-y-auto px-2" data-testid="sidebar-places">
        <section aria-labelledby="sidebar-own" data-testid="sidebar-own">
          <h2 id="sidebar-own" className={HEADING}>
            {t('lists.own')}
          </h2>
          {lists && own.length === 0 && <p className="m-0 px-2 py-1 text-[13px] leading-[1.45] text-mist-500">{t('lists.noneYet')}</p>}
          {own.map((list) => (
            <ListEntry key={list.id} list={list} onNavigate={onNavigate} onMenu={menu.open} />
          ))}
        </section>
        {shared.length > 0 && (
          <section aria-labelledby="sidebar-shared" className="pt-1" data-testid="sidebar-shared">
            <h2 id="sidebar-shared" className={HEADING}>
              {terms.sharedWithMe}
            </h2>
            {shared.map((list) => (
              <ListEntry key={list.id} list={list} onNavigate={onNavigate} onMenu={menu.open} />
            ))}
          </section>
        )}
        <section className="pt-3">
          <NavLink to="/stats" end onClick={onNavigate} className={entryLook} data-testid="sidebar-stats">
            <BarChart3 className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{t('stats.title')}</span>
          </NavLink>
        </section>
      </div>
      <div className="border-t border-ink-700 p-2">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          aria-label={`${shown} · ${t('nav.settings')}`}
          title={`${shown} · ${t('nav.settings')}`}
          className={entryLook}
          data-testid="sidebar-account"
        >
          <Avatar accountId={me?.id ?? 0} name={shown} stamp={me?.avatar} />
          {/* The gear says "settings"; the word stays only for screen readers and the tooltip. */}
          <span className="min-w-0 flex-1 truncate">{shown}</span>
          <Settings className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden data-testid="sidebar-gear" />
        </NavLink>
      </div>
      {menu.node}
      {creating && (
        <ListDialog
          onClose={() => setCreating(false)}
          onSaved={(list) => {
            setCreating(false)
            void reloadLists()
            onNavigate?.()
            navigate(`/l/${list.id}`)
          }}
        />
      )}
    </nav>
  )
}
