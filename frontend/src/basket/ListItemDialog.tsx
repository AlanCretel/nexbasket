/**
 * A thing of one list's own ("Luftballons" on the party list, "Lego für Paul" on the presents): its name, its icon and
 * its department. The icon guesses itself from the name as the input does, until one is chosen: a food icon of the
 * app's set, or any symbol of the kit's catalogue in a colour (`SymbolColorDialog`).
 */
import { Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '../components/Dialog'
import { useAuth } from '../state/auth'
import { SymbolColorDialog, type SymbolColor } from '../vendor/nexui'
import { basketApi, type ListItem } from './api'
import { CATEGORIES, ITEMS, suggest } from './engine'
import { colorChoices, recentColorsKey, symbolIcon, symbolIconOf } from './palette'
import { FoodIcon } from './ui'
import { useLang } from './util'

const FOOD_ICONS = [...new Set(ITEMS.filter((it) => it.id !== 'other').map((it) => it.icon))]
const FIRST_SYMBOL = { symbol: 'gift', color: 'berry' }

export function ListItemDialog({ listId, thing, name: typed = '', onClose, onSaved }: { listId: number; thing?: ListItem; name?: string; onClose: () => void; onSaved: (thing: ListItem) => void }) {
  const { t } = useTranslation()
  const lang = useLang()
  const { me } = useAuth()
  const [name, setName] = useState(thing?.name ?? typed)
  const [chosen, setChosen] = useState<string | null>(thing?.icon ?? null)
  const [cat, setCat] = useState<string | null>(thing?.cat ?? null)
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')

  // What the input would make of the name: its icon and department until the person picks their own.
  const guess = useMemo(() => {
    const top = suggest(name, {}).list[0]
    return top && top.item ? { icon: top.icon, cat: top.cat } : null
  }, [name])
  const icon = chosen ?? guess?.icon ?? 'other'
  const department = cat ?? guess?.cat ?? 'other'
  const symbol = symbolIcon(icon)

  const save = async () => {
    const clean = name.trim()
    if (!clean || busy) return
    setBusy(true)
    setFailed('')
    try {
      onSaved(thing ? await basketApi.patchItem(thing.id, { name: clean, icon, cat: department }) : await basketApi.addItem(listId, { name: clean, icon, cat: department }))
    } catch (error) {
      setFailed((error as { code?: string }).code === 'item_exists' ? t('errors.item_exists') : t('basket.error'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!thing || !window.confirm(t('basket.itemDeleteAsk', { name: thing.name }))) return
    await basketApi.removeItem(thing.id)
    onClose()
  }

  if (choosing) {
    const look: SymbolColor = symbol ? { symbol: symbol.name, color: symbol.color } : FIRST_SYMBOL
    return (
      <SymbolColorDialog
        value={look}
        colors={colorChoices(t)}
        recentKey={recentColorsKey(me?.id)}
        name={name.trim() || t('basket.itemName')}
        fallback="package"
        onSave={(next) => {
          setChosen(symbolIconOf(next.symbol || 'package', next.color || 'berry'))
          setChoosing(false)
        }}
        onClose={() => setChoosing(false)}
        testId="item-look"
      />
    )
  }

  return (
    <Dialog title={thing ? t('basket.itemEdit') : t('basket.itemNew')} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <p className="mt-0 mb-3 text-[13px] text-mist-500">{t('basket.itemHint')}</p>
        <label className="mb-1.5 block text-[13px] font-semibold text-mist-500" htmlFor="nb-item-name">
          {t('basket.itemName')}
        </label>
        <div className="flex items-center gap-2">
          <FoodIcon name={icon} size={44} />
          <input id="nb-item-name" className="nn-field" value={name} maxLength={80} autoFocus onChange={(event) => setName(event.target.value)} placeholder={t('basket.itemNamePh')} data-testid="item-name" />
        </div>

        <div className="mt-4 mb-1.5 flex items-baseline gap-2">
          <span className="text-[13px] font-semibold text-mist-500">{t('basket.icon')}</span>
          <span className="flex-1" />
          <button type="button" className="border-0 bg-transparent p-0 text-[13px] font-semibold text-accent-400 hover:underline" onClick={() => setChoosing(true)} data-testid="item-symbol">
            {t('basket.itemSymbol')}
          </button>
        </div>
        <div className="nb-scroll grid max-h-[176px] grid-cols-[repeat(auto-fill,minmax(48px,1fr))] gap-1.5 overflow-y-auto">
          {symbol && (
            <button type="button" aria-pressed aria-label={t('basket.itemSymbol')} className="nb-chip flex h-12 items-center justify-center px-0" onClick={() => setChoosing(true)}>
              <FoodIcon name={icon} size={32} />
            </button>
          )}
          {FOOD_ICONS.map((food) => (
            <button key={food} type="button" aria-label={food} className="nb-chip flex h-12 items-center justify-center px-0" aria-pressed={icon === food} onClick={() => setChosen(food)}>
              <FoodIcon name={food} size={32} />
            </button>
          ))}
        </div>

        <div className="mt-4 mb-1.5 text-[13px] font-semibold text-mist-500">{t('basket.department')}</div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" className="nb-chip" aria-pressed={department === c.id} onClick={() => setCat(c.id)}>
              {c[lang]}
            </button>
          ))}
        </div>

        {failed && <p className="mt-3 text-[13px] text-bad-500">{failed}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          {thing && (
            <button type="button" className="nn-btn nn-btn-danger" onClick={() => void remove()}>
              <Trash2 className="h-4 w-4" aria-hidden /> {t('basket.itemDelete')}
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="nn-btn" onClick={onClose}>
            {t('basket.cancel')}
          </button>
          <button type="submit" className="nn-btn nn-btn-accent" disabled={!name.trim() || busy} data-testid="item-save">
            {thing ? t('basket.save') : t('basket.create')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
