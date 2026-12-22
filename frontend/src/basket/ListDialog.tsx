/**
 * New list, or rename a list; its symbol and colour through the kit's dialog "Symbol und Farbe" (ui 1.6.0, as
 * nexnotes' folders and nexdesign's), stored together with the name on "Anlegen" or "Speichern". The owner can delete
 * the list here.
 */
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '../components/Dialog'
import { useAuth } from '../state/auth'
import { SymbolColorDialog, type SymbolColor } from '../vendor/nexui'
import { basketApi, type ListSummary } from './api'
import { colorChoices, LIST_SYMBOL, recentColorsKey } from './palette'
import { reloadLists } from './store'
import { ListMark } from './ui'

export function ListDialog({ list, onClose, onSaved, onDeleted }: { list?: ListSummary; onClose: () => void; onSaved: (list: ListSummary) => void; onDeleted?: () => void }) {
  const { t } = useTranslation()
  const { me } = useAuth()
  const [name, setName] = useState(list?.name ?? '')
  const [look, setLook] = useState<SymbolColor>({ symbol: list?.icon ?? LIST_SYMBOL, color: list?.color ?? '' })
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const save = async () => {
    const clean = name.trim()
    if (!clean || busy) return
    setBusy(true)
    setFailed(false)
    try {
      onSaved(
        list
          ? await basketApi.patchList(list.id, { name: clean, icon: look.symbol, color: look.color })
          : await basketApi.createList(clean, look.symbol, look.color),
      )
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!list || !window.confirm(t('basket.deleteAsk', { name: list.name }))) return
    await basketApi.deleteList(list.id)
    void reloadLists()
    onDeleted?.()
  }

  if (choosing) {
    return (
      <SymbolColorDialog
        value={look}
        colors={colorChoices(t)}
        none
        recentKey={recentColorsKey(me?.id)}
        name={name.trim() || t('basket.defaultList')}
        fallback={LIST_SYMBOL}
        onSave={(chosen) => {
          setLook(chosen)
          setChoosing(false)
        }}
        onClose={() => setChoosing(false)}
        testId="list-look"
      />
    )
  }

  return (
    <Dialog title={list ? t('basket.listSettings') : t('lists.new')} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <label className="mb-1.5 block text-[13px] font-semibold text-mist-500" htmlFor="nb-list-name">
          {t('basket.newListName')}
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[9px] border border-ink-700 bg-ink-900 transition-colors hover:bg-ink-800"
            onClick={() => setChoosing(true)}
            aria-label={t('lists.look')}
            title={t('lists.look')}
            data-testid="list-look-open"
          >
            <ListMark icon={look.symbol} color={look.color} size={20} />
          </button>
          <input id="nb-list-name" className="nn-field" value={name} maxLength={80} autoFocus onChange={(event) => setName(event.target.value)} placeholder={t('basket.defaultList')} />
        </div>
        <button type="button" className="mt-2 border-0 bg-transparent p-0 text-[13px] font-semibold text-accent-400 hover:underline" onClick={() => setChoosing(true)}>
          {t('lists.look')}
        </button>
        {failed && <p className="mt-3 text-[13px] text-bad-500">{t('basket.error')}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          {list && list.role === 'owner' && (
            <button type="button" className="nn-btn nn-btn-danger" onClick={() => void remove()}>
              <Trash2 className="h-4 w-4" aria-hidden /> {t('basket.deleteList')}
            </button>
          )}
          <span className="flex-1" />
          <button type="button" className="nn-btn" onClick={onClose}>
            {t('basket.cancel')}
          </button>
          <button type="submit" className="nn-btn nn-btn-accent" disabled={!name.trim() || busy}>
            {list ? t('basket.save') : t('basket.create')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
