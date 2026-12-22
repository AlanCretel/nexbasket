/**
 * The quick selection in the place for adding (the column beside the list, or the sheet on a phone): first the account's favourites, then the list's
 * own things (only its members see them), then what is put on this list often (counted by the server), then every
 * item of the catalogue by department. A tap puts it on
 * the list; an item with kinds asks for the kind first ("Brot" → Toastbrot, Graubrot …, or just Brot). Holding a tile
 * (or the right mouse button) marks it as a favourite or takes it back; in the menu of kinds every kind has its star.
 */
import { Check, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Menu, type MenuAnchor } from '../components/Menu'
import { basketApi, type Entry, type FavoriteDraft, type ListFull, type ListItem } from './api'
import { CATEGORIES, ITEMS, itemDraft, thingDraft, variantDraft, view, type Draft } from './engine'
import { favoriteOf, favoritesOn, scoped, toggleFavorite, useFavorites } from './favorites'
import { ListItemDialog } from './ListItemDialog'
import { FoodIcon, Section } from './ui'
import { useLang } from './util'

const HOLD_MS = 450

type Pick = { key: string; draft: Draft; kinds?: string; thing?: ListItem }

const asDraft = ({ item, variant, label, own_label, icon, cat }: FavoriteDraft): Draft => ({ item, variant, label, own_label, icon, cat, how: 'exact', qty: null, unit: '', store: '' })

const keyOf = (d: FavoriteDraft) => `${d.item}|${d.variant.toLowerCase()}|${d.label.toLowerCase()}`

export function QuickPick({ list, onAdd, onChanged }: { list: ListFull; onAdd: (draft: Draft) => void; onChanged: () => void }) {
  const { t } = useTranslation()
  const lang = useLang()
  const favorites = useFavorites()
  const [cat, setCat] = useState(CATEGORIES[0].id)
  const [kinds, setKinds] = useState<{ item: string; anchor: MenuAnchor } | null>(null)
  const [hold, setHold] = useState<{ pick: Pick; anchor: MenuAnchor } | null>(null)
  const [editing, setEditing] = useState<{ thing?: ListItem } | null>(null)

  const open = useMemo(() => new Map(list.entries.map((e) => [keyOf(e), e])), [list.entries])
  const shown = favoritesOn(favorites, list.id)
  const things = list.items.map((thing) => ({ thing, draft: thingDraft(thing) }))
  const thingOf = new Map(things.map(({ thing, draft }) => [keyOf(draft), thing]))
  const favs: Pick[] = shown.map((f) => ({ key: 'f' + f.id, draft: asDraft(f), thing: thingOf.get(keyOf(f)) }))
  const favKeys = new Set(shown.map(keyOf))
  const own: Pick[] = things.filter(({ draft }) => !favKeys.has(keyOf(draft))).map(({ thing, draft }) => ({ key: 't' + thing.id, draft, thing }))
  const ownKeys = new Set(things.map(({ draft }) => keyOf(draft)))
  const often: Pick[] = list.often
    .filter((e) => !favKeys.has(keyOf(e)) && !ownKeys.has(keyOf(e)))
    .slice(0, 12)
    .map((e: Entry) => ({ key: 'o' + e.id, draft: asDraft(e) }))
  const items: Pick[] = ITEMS.filter((it) => it.cat === cat && it.id !== 'other').map((it) => ({ key: 'i' + it.id, draft: itemDraft(it), kinds: it.v.length ? it.id : undefined }))
  const kindsOf = kinds ? ITEMS.find((it) => it.id === kinds.item) : undefined

  const tap = (pick: Pick, anchor: HTMLElement) => {
    if (pick.kinds) setKinds({ item: pick.kinds, anchor })
    else onAdd(pick.draft)
  }

  const tiles = (picks: Pick[], more?: ReactNode) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-2">
      {picks.map((pick) => (
        <QuickTile key={pick.key} pick={pick} on={open.get(keyOf(pick.draft))} favorite={!!favoriteOf(scoped(pick.draft, list.id))} onTap={tap} onHold={(anchor) => setHold({ pick, anchor })} />
      ))}
      {more}
    </div>
  )

  return (
    <div data-testid="quick-pick">
      {favs.length > 0 && (
        <Section title={t('basket.favorites')} aside={<Star className="h-3.5 w-3.5 fill-current text-accent-400" aria-hidden />}>
          {tiles(favs)}
        </Section>
      )}
      <Section title={t('basket.ownItems')} aside={<span className="text-xs text-mist-500">{t('basket.ownItemsHint')}</span>}>
        {tiles(
          own,
          <button type="button" className="nb-tile" style={{ height: 92, borderStyle: 'dashed', background: 'transparent' }} onClick={() => setEditing({})} data-testid="item-new">
            <Plus className="h-7 w-7 text-mist-500" aria-hidden />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: '15px' }}>{t('basket.itemNew')}</span>
          </button>,
        )}
      </Section>
      {often.length > 0 && <Section title={t('basket.frequent')}>{tiles(often)}</Section>}
      <Section title={t('basket.allItems')} aside={favs.length === 0 ? <span className="text-xs text-mist-500">{t('basket.favoriteHint')}</span> : undefined}>
        <div className="nb-scroll -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t('basket.allItems')}>
          {CATEGORIES.filter((c) => ITEMS.some((it) => it.cat === c.id && it.id !== 'other')).map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} aria-pressed={cat === c.id} className="nb-chip shrink-0" onClick={() => setCat(c.id)}>
              {c[lang]}
            </button>
          ))}
        </div>
        {tiles(items)}
      </Section>

      {kinds && kindsOf && (
        <Menu anchor={kinds.anchor} onClose={() => setKinds(null)} label={kindsOf[lang]} align="start" width={250} testId="kinds-menu">
          {[{ draft: itemDraft(kindsOf), name: t('basket.justItem', { name: kindsOf[lang] }) }, ...kindsOf.v.map((v, j) => ({ draft: variantDraft(kindsOf, j), name: v[lang] }))].map(({ draft, name }) => {
            const starred = !!favoriteOf(draft)
            return (
              <div key={draft.variant || '-'} className="flex items-center">
                <button
                  type="button"
                  role="menuitem"
                  className="nn-menu-item min-w-0 flex-1"
                  onClick={() => {
                    setKinds(null)
                    onAdd(draft)
                  }}
                >
                  <FoodIcon name={draft.icon} size={22} />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {open.has(keyOf(draft)) && <Check className="h-4 w-4 shrink-0 text-ok-500" aria-label={t('basket.onList')} />}
                </button>
                <button
                  type="button"
                  className="shrink-0 rounded-lg p-1.5 text-mist-500 hover:bg-ink-800 hover:text-accent-400"
                  aria-pressed={starred}
                  aria-label={starred ? t('basket.unfavorite') : t('basket.favorite')}
                  title={starred ? t('basket.unfavorite') : t('basket.favorite')}
                  onClick={() => void toggleFavorite(draft)}
                >
                  <Star className={'h-4 w-4 ' + (starred ? 'fill-current text-accent-400' : '')} aria-hidden />
                </button>
              </div>
            )
          })}
        </Menu>
      )}

      {hold && (
        <Menu anchor={hold.anchor} onClose={() => setHold(null)} label={view(hold.pick.draft, lang).label} align="start" width={240} testId="quick-menu">
          <button
            type="button"
            role="menuitem"
            className="nn-menu-item"
            onClick={() => {
              setHold(null)
              void toggleFavorite(scoped(hold.pick.draft, list.id))
            }}
            data-testid="quick-favorite"
          >
            <Star className={'h-4 w-4 shrink-0 ' + (favoriteOf(scoped(hold.pick.draft, list.id)) ? 'fill-current text-accent-400' : '')} strokeWidth={1.8} aria-hidden />
            {favoriteOf(scoped(hold.pick.draft, list.id)) ? t('basket.unfavorite') : t('basket.favorite')}
          </button>
          {hold.pick.thing && (
            <button
              type="button"
              role="menuitem"
              className="nn-menu-item"
              onClick={() => {
                const thing = hold.pick.thing
                setHold(null)
                setEditing({ thing })
              }}
            >
              <Pencil className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
              {t('basket.itemEdit')}
            </button>
          )}
          {hold.pick.thing && (
            <button
              type="button"
              role="menuitem"
              className="nn-menu-item text-bad-500 not-disabled:hover:text-bad-500"
              onClick={() => {
                const thing = hold.pick.thing!
                setHold(null)
                if (window.confirm(t('basket.itemDeleteAsk', { name: thing.name }))) void basketApi.removeItem(thing.id).then(onChanged, onChanged)
              }}
            >
              <Trash2 className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
              {t('basket.itemDelete')}
            </button>
          )}
          {hold.pick.kinds && (
            <button
              type="button"
              role="menuitem"
              className="nn-menu-item"
              onClick={() => {
                const anchor = hold.anchor
                setHold(null)
                setKinds({ item: hold.pick.kinds!, anchor })
              }}
            >
              <FoodIcon name={hold.pick.draft.icon} size={16} />
              {t('basket.chooseKind')}
            </button>
          )}
        </Menu>
      )}

      {editing && (
        <ListItemDialog
          listId={list.id}
          thing={editing.thing}
          onClose={() => {
            setEditing(null)
            onChanged()
          }}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

function QuickTile({ pick, on, favorite, onTap, onHold }: { pick: Pick; on?: Entry; favorite: boolean; onTap: (pick: Pick, anchor: HTMLElement) => void; onHold: (anchor: MenuAnchor) => void }) {
  const { t } = useTranslation()
  const lang = useLang()
  const press = useRef<{ timer: number; fired: boolean; x: number; y: number } | null>(null)
  const v = view({ ...pick.draft, qty: null, unit: '' }, lang)
  const sub = pick.draft.variant && v.v && v.v[lang] !== v.label ? v.v[lang] : ''
  const stop = () => {
    if (press.current) window.clearTimeout(press.current.timer)
  }
  return (
    <button
      type="button"
      className="nb-tile"
      style={{ height: 92 }}
      aria-label={[v.label, sub, on ? t('basket.onList') : '', favorite ? t('basket.favorites') : ''].filter(Boolean).join(', ')}
      onPointerDown={(event: ReactPointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return
        const target = event.currentTarget
        const current = { timer: 0, fired: false, x: event.clientX, y: event.clientY }
        current.timer = window.setTimeout(() => {
          current.fired = true
          if (navigator.vibrate) navigator.vibrate(10)
          onHold(target)
        }, HOLD_MS)
        press.current = current
      }}
      onPointerMove={(event) => {
        const current = press.current
        if (current && (Math.abs(event.clientX - current.x) > 10 || Math.abs(event.clientY - current.y) > 10)) {
          stop()
          current.fired = true
        }
      }}
      onPointerUp={(event) => {
        const current = press.current
        press.current = null
        if (!current) return
        window.clearTimeout(current.timer)
        if (!current.fired) onTap(pick, event.currentTarget)
      }}
      onPointerCancel={() => {
        stop()
        press.current = null
      }}
      onPointerLeave={() => {
        stop()
        press.current = null
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onTap(pick, event.currentTarget)
        }
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          onHold(event.currentTarget)
        }
      }}
      onContextMenu={(event: ReactMouseEvent) => {
        event.preventDefault()
        stop()
        press.current = null
        onHold({ x: event.clientX, y: event.clientY })
      }}
      data-on={!!on}
      data-testid="quick-tile"
    >
      {favorite && <Star className="h-3 w-3 fill-current text-accent-400" style={{ position: 'absolute', top: 7, left: 7 }} aria-hidden />}
      {on && (
        <span className="flex items-center gap-0.5 text-ok-500" style={{ position: 'absolute', top: 6, right: 7, fontSize: 10, fontWeight: 700 }} aria-hidden>
          <Check className="h-3 w-3" strokeWidth={3} />
          {on.qty && on.qty > 1 ? on.qty : ''}
        </span>
      )}
      <FoodIcon name={pick.draft.icon} size={38} />
      <span className="nb-clamp" style={{ fontSize: 12, fontWeight: 600, lineHeight: '15px' }}>
        {v.label}
      </span>
      {sub && (
        <span className="nb-clamp" style={{ fontSize: 10, color: 'var(--mu)', lineHeight: '12px' }}>
          {sub}
        </span>
      )}
    </button>
  )
}
