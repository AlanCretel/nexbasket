/**
 * The account's favourites, once for the whole tab: the quick selection, the details of an entry and the catalogue
 * read and change the same state. A favourite is found by item, kind and label (as the server compares them).
 */
import { useEffect, useSyncExternalStore } from 'react'

import { basketApi, type Favorite, type FavoriteDraft } from './api'

let favorites: Favorite[] = []
let loaded = false
const listeners = new Set<() => void>()

function set(next: Favorite[]) {
  favorites = next
  listeners.forEach((listener) => listener())
}

export function reloadFavorites(): Promise<void> {
  return basketApi.favorites().then(set, () => undefined)
}

/** Forget everything (another account signs in in this tab). */
export function forgetFavorites(): void {
  loaded = false
  set([])
}

const same = (a: FavoriteDraft, b: FavoriteDraft) => a.item === b.item && a.variant.toLowerCase() === b.variant.toLowerCase() && a.label.toLowerCase() === b.label.toLowerCase()

/** Where a favourite belongs: a catalogue item to every list, a thing of one's own words to the list it was marked
 *  on (a party's balloons never show among the groceries, nor to anybody outside the party list). */
export function scoped<T extends FavoriteDraft>(draft: T, listId: number | null): T {
  return { ...draft, list_id: draft.item || listId === null ? null : listId }
}

/** The favourite for a draft: one of every list, or one of the draft's list. */
export function favoriteOf(draft: FavoriteDraft): Favorite | undefined {
  return favorites.find((favorite) => same(favorite, draft) && (favorite.list_id == null || favorite.list_id === (draft.list_id ?? null)))
}

/** The favourites that show on a list. */
export function favoritesOn(all: Favorite[], listId: number): Favorite[] {
  return all.filter((favorite) => favorite.list_id == null || favorite.list_id === listId)
}

/** Marks or unmarks; the state changes at once and follows the server's answer. */
export async function toggleFavorite(draft: FavoriteDraft): Promise<void> {
  const found = favoriteOf(draft)
  if (found) {
    set(favorites.filter((favorite) => favorite.id !== found.id))
    await basketApi.unfavor(found.id).catch(() => undefined)
  } else {
    const { item, variant, label, own_label, icon, cat } = draft
    const list_id = draft.list_id ?? null
    set([...favorites, { item, variant, label, own_label, icon, cat, list_id, id: -Date.now(), at: new Date().toISOString() }])
    await basketApi.favor({ item, variant, label, own_label, icon, cat, list_id }).catch(() => undefined)
  }
  await reloadFavorites()
}

export function useFavorites(): Favorite[] {
  useEffect(() => {
    if (!loaded) {
      loaded = true
      void reloadFavorites()
    }
  }, [])
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => favorites,
  )
}
