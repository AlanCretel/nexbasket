/** The server's lists, entries, sharing and learned words, and the stream that says when a list changed. */
import { useEffect, useRef, useSyncExternalStore } from 'react'

import { api, tabId } from '../api/client'
import type { ShareRequest } from '../vendor/nexteilen'
import type { Draft, Learned } from './engine'

export type Person = { id: number; name: string; display_name: string; avatar_at: string | null }
export type Member = Person & { role: 'owner' | 'edit' | 'view' }
export type Role = 'owner' | 'edit' | 'view'

export type Entry = {
  id: string
  item: string
  variant: string
  label: string
  own_label: boolean
  icon: string
  cat: string
  qty: number | null
  unit: string
  store: string
  comment: string
  added_by: number | null
  added_at: string
  updated_at: string
  done_at: string | null
  done_by: number | null
  count?: number
}

export type ListSummary = {
  id: number
  name: string
  /** A lucide name of the ui kit's catalogue. */
  icon: string
  /** One of the twelve keys of `palette.ts`, `#rrggbb`, or '' for none. */
  color: string
  role: Role
  open: number
  new: number
  preview: string[]
  members: Member[]
  created_at: string
}

/** A thing of one list's own; `icon` is a food icon or `l:<symbol>:<colour>` (see `ui.tsx`). */
export type ListItem = { id: number; name: string; icon: string; cat: string }

/** An open entry taken off without being bought. */
export type Removal = { id: number; item: string; variant: string; label: string; own_label: boolean; icon: string; cat: string; qty: number | null; unit: string; added_by: number | null; added_at: string; removed_by: number | null; removed_at: string }

export type ListFull = ListSummary & { seen_at: string | null; entries: Entry[]; recent: Entry[]; often: Entry[]; items: ListItem[]; removed: Removal[] }

/** One thing bought, as the statistics count it. */
export type Purchase = { at: string; list_id?: number; item: string; variant: string; label: string; own_label: boolean; icon: string; cat: string; qty: number | null; unit: string; by: number | null; added_by?: number | null }
/** Something put on a list (open, bought or taken off since), when and by whom. */
export type PutOn = { at: string; by: number | null; list_id: number; item: string; variant: string; label: string; own_label: boolean; icon: string }
/** Something taken off a list without being bought. */
export type TakenOff = PutOn & { added_by: number | null }
export type Stats = { first: string | null; last: string | null; total: number; people: Record<string, Person>; purchases: Purchase[]; added?: PutOn[]; removed?: TakenOff[] }

export type EntryChange = Partial<Pick<Entry, 'item' | 'variant' | 'label' | 'own_label' | 'icon' | 'cat' | 'qty' | 'unit' | 'store' | 'comment'>> & { clear_qty?: boolean }

export type LearnedWord = { word: string; item: string; variant: string; icon: string; cat: string; by: Person | null; at: string }

/** What a favourite keeps: enough to put it on a list as it is. */
export type FavoriteDraft = { item: string; variant: string; label: string; own_label: boolean; icon: string; cat: string; list_id?: number | null }
export type Favorite = FavoriteDraft & { id: number; at: string }

export function newId(): string {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export const basketApi = {
  lists: () => api<ListSummary[]>('/api/lists'),
  createList: (name: string, icon: string, color: string) => api<ListSummary>('/api/lists', { method: 'POST', body: { name, icon, color } }),
  patchList: (id: number, change: { name?: string; icon?: string; color?: string }) => api<ListSummary>(`/api/lists/${id}`, { method: 'PATCH', body: change }),
  deleteList: (id: number) => api<void>(`/api/lists/${id}`, { method: 'DELETE' }),
  list: (id: number) => api<ListFull>(`/api/lists/${id}`),
  seen: (id: number) => api<void>(`/api/lists/${id}/seen`, { method: 'POST' }),
  add: (listId: number, draft: Draft & { id?: string; comment?: string }) => {
    const { how: _how, ...body } = draft
    return api<{ entry: Entry; merged: boolean; repeated: boolean }>(`/api/lists/${listId}/entries`, { method: 'POST', body })
  },
  patch: (id: string, change: EntryChange) => api<Entry>(`/api/entries/${id}`, { method: 'PATCH', body: change }),
  done: (id: string) => api<Entry>(`/api/entries/${id}/done`, { method: 'POST' }),
  undone: (id: string) => api<Entry>(`/api/entries/${id}/undone`, { method: 'POST' }),
  remove: (id: string) => api<void>(`/api/entries/${id}`, { method: 'DELETE' }),
  move: (id: string, listId: number) => api<Entry>(`/api/entries/${id}/move`, { method: 'POST', body: { list_id: listId } }),
  clearRecent: (listId: number) => api<void>(`/api/lists/${listId}/done`, { method: 'POST' }),
  learned: () => api<LearnedWord[]>('/api/learned'),
  learn: (word: string, item: string, variant: string, icon: string, cat: string) => api<LearnedWord>('/api/learned', { method: 'PUT', body: { word, item, variant, icon, cat } }),
  forget: (word: string) => api<void>(`/api/learned/${encodeURIComponent(word)}`, { method: 'DELETE' }),
  addItem: (listId: number, thing: { name: string; icon: string; cat: string }) => api<ListItem>(`/api/lists/${listId}/items`, { method: 'POST', body: thing }),
  patchItem: (id: number, change: { name?: string; icon?: string; cat?: string }) => api<ListItem>(`/api/list-items/${id}`, { method: 'PATCH', body: change }),
  removeItem: (id: number) => api<void>(`/api/list-items/${id}`, { method: 'DELETE' }),
  /** One list's statistics, or with `null` those of every list this account sees. */
  stats: (listId: number | null, start?: string, end?: string) => {
    const query = new URLSearchParams()
    if (start) query.set('start', start)
    if (end) query.set('end', end)
    const tail = query.toString()
    return api<Stats>(`${listId === null ? '/api/stats' : `/api/lists/${listId}/stats`}${tail ? '?' + tail : ''}`)
  },
  favorites: () => api<Favorite[]>('/api/favorites'),
  favor: (draft: FavoriteDraft) => api<Favorite>('/api/favorites', { method: 'PUT', body: draft }),
  unfavor: (id: number) => api<void>(`/api/favorites/${id}`, { method: 'DELETE' }),
}

// --- sharing (module teilen, `/api/sharing`) ----------------------------------------------------------------------

export const LIST_KIND = 'list'

export const shareRequest: ShareRequest = <T>(path: string, init?: Parameters<ShareRequest>[1]) => api<T>(path, init)

/** Leaves a list somebody shared: the module's way, the own person taken off. */
export const leaveList = (listId: number, me: number) => api<void>(`/api/sharing/${LIST_KIND}/${listId}/people/${me}`, { method: 'DELETE' })

// --- learned words, shared by every page -------------------------------------------------------------------------

let learnedWords: LearnedWord[] = []
let learnedMap: Learned = {}
const learnedListeners = new Set<() => void>()
let learnedLoaded = false

function setLearned(words: LearnedWord[]) {
  learnedWords = words
  learnedMap = Object.fromEntries(words.map((w) => [w.word, { item: w.item, variant: w.variant, icon: w.icon, cat: w.cat }]))
  learnedListeners.forEach((listener) => listener())
}

export function forgetLearned(): void {
  learnedLoaded = false
  setLearned([])
}

export function reloadLearned(): void {
  void basketApi.learned().then(setLearned).catch(() => undefined)
}

export function useLearned(): { map: Learned; words: LearnedWord[] } {
  useEffect(() => {
    if (!learnedLoaded) {
      learnedLoaded = true
      reloadLearned()
    }
  }, [])
  const map = useSyncExternalStore((listener) => { learnedListeners.add(listener); return () => learnedListeners.delete(listener) }, () => learnedMap)
  return { map, words: learnedWords }
}

// --- the live stream ---------------------------------------------------------------------------------------------

export type LiveEvent = { list: number; kind: 'entry' | 'list' | 'gone'; by: number | null; origin: string }
type Status = 'live' | 'connecting' | 'offline'

const liveListeners = new Set<(event: LiveEvent) => void>()
const statusListeners = new Set<() => void>()
let source: EventSource | null = null
let status: Status = 'connecting'

function setStatus(next: Status) {
  if (status === next) return
  status = next
  statusListeners.forEach((listener) => listener())
}

function connect() {
  if (source) return
  source = new EventSource('/api/events')
  source.onopen = () => setStatus('live')
  source.onerror = () => setStatus(navigator.onLine ? 'connecting' : 'offline')
  source.onmessage = (message) => {
    try {
      const event = JSON.parse(message.data) as LiveEvent
      event.origin = event.origin === tabId() ? 'self' : 'other'
      liveListeners.forEach((listener) => listener(event))
    } catch {
      // A line that is not ours.
    }
  }
}

/** Calls `onEvent` for every change of a list this account sees. */
export function useLive(onEvent: (event: LiveEvent) => void): void {
  const ref = useRef(onEvent)
  useEffect(() => {
    ref.current = onEvent
  })
  useEffect(() => {
    connect()
    const listener = (event: LiveEvent) => ref.current(event)
    liveListeners.add(listener)
    return () => {
      liveListeners.delete(listener)
    }
  }, [])
}

export function useLiveStatus(): Status {
  useEffect(() => connect(), [])
  return useSyncExternalStore((listener) => { statusListeners.add(listener); return () => statusListeners.delete(listener) }, () => status)
}

/** Closes the stream (signing out). */
export function closeLive(): void {
  source?.close()
  source = null
  setStatus('connecting')
}
