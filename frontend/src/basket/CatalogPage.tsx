/**
 * "Artikel & Icons", an area of the settings (`/settings/catalog`): what the recognition knows (items, their words and
 * kinds) and what this server learned. `/catalog`, its address before, leads there.
 */
import { Search, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'

import { basketApi, reloadLearned, useLearned } from './api'
import { categoryName, CATEGORIES, ITEMS, item, itemDraft, norm } from './engine'
import { favoriteOf, toggleFavorite, useFavorites } from './favorites'
import { FoodIcon, Section } from './ui'
import { useLang } from './util'

export function CatalogPage() {
  return <Navigate to="/settings/catalog" replace />
}

export function CatalogArea() {
  const { t } = useTranslation()
  const lang = useLang()
  const { words } = useLearned()
  useFavorites()
  const [q, setQ] = useState('')
  const needle = norm(q)
  const shown = ITEMS.filter((it) => it.id !== 'other' && (!needle || [it.de, it.en, ...it.syn, ...it.v.flatMap((v) => [v.de, v.en, ...v.syn])].some((w) => norm(w).includes(needle))))

  return (
    <div className="nb">

      <Section title={t('basket.learned')}>
        <p className="m-0 mb-2 px-1 text-[13px] leading-[1.5] text-mist-500">{t('basket.learnedSub')}</p>
        {words.length === 0 ? (
          <p className="m-0 px-1 text-[13px] text-mist-500">{t('basket.learnedNone')}</p>
        ) : (
          <div className="nn-card overflow-hidden">
            {words.map((word, i) => (
              <div key={word.word} className={'flex items-center gap-3 px-3.5 py-2.5 ' + (i ? 'border-t border-ink-700' : '')} data-testid="learned">
                <FoodIcon name={word.icon} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-mist-100">{word.word.charAt(0).toUpperCase() + word.word.slice(1)}</span>
                  <span className="block truncate text-xs text-mist-500">
                    {[item(word.item)[lang], word.by?.display_name].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <button type="button" className="nn-btn nn-btn-ghost" onClick={() => void basketApi.forget(word.word).then(reloadLearned)}>
                  <Trash2 className="h-4 w-4" aria-hidden /> {t('basket.forget')}
                </button>
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="mt-6 mb-2 flex h-11 items-center gap-2 rounded-[9px] border border-edge bg-ink-900 px-3 focus-within:border-accent-700">
        <Search className="h-4 w-4 text-mist-500" aria-hidden />
        <input className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-mist-100 outline-none" placeholder={t('basket.search')} aria-label={t('basket.search')} value={q} onChange={(event) => setQ(event.target.value)} />
      </div>

      {CATEGORIES.map((cat) => {
        const items = shown.filter((it) => it.cat === cat.id)
        if (!items.length) return null
        return (
          <Section key={cat.id} title={categoryName(cat.id, lang)}>
            <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))]">
              {items.map((it) => (
                <div key={it.id} className="nn-card relative flex gap-3 p-3 pr-10">
                  <button
                    type="button"
                    className="absolute top-2 right-2 rounded-lg p-1.5 text-mist-500 hover:bg-ink-800 hover:text-accent-400"
                    aria-pressed={!!favoriteOf(itemDraft(it))}
                    aria-label={favoriteOf(itemDraft(it)) ? t('basket.unfavorite') : t('basket.favorite')}
                    title={favoriteOf(itemDraft(it)) ? t('basket.unfavorite') : t('basket.favorite')}
                    onClick={() => void toggleFavorite(itemDraft(it))}
                    data-testid="catalog-favorite"
                  >
                    <Star className={'h-4 w-4 ' + (favoriteOf(itemDraft(it)) ? 'fill-current text-accent-400' : '')} aria-hidden />
                  </button>
                  <FoodIcon name={it.icon} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-mist-100">{it[lang]}</div>
                    {it.syn.length > 0 && <div className="truncate text-xs text-mist-500">{t('basket.also', { words: it.syn.slice(0, 4).join(', ') })}</div>}
                    {it.v.length > 0 && <div className="mt-0.5 text-xs leading-[1.45] text-mist-400">{it.v.map((v) => v[lang]).join(' · ')}</div>}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )
      })}
    </div>
  )
}
