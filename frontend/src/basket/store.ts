/**
 * The account's lists, once for the whole tab: the sidebar and the start page read the same state, and a change
 * anywhere (here or on another device) loads them anew.
 */
import { useEffect, useSyncExternalStore } from 'react'

import { onAccountChange } from '../state/account'
import { basketApi, closeLive, forgetLearned, useLive, type ListSummary } from './api'
import { forgetFavorites } from './favorites'

let lists: ListSummary[] | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(next: ListSummary[] | null) {
  lists = next
  listeners.forEach((listener) => listener())
}

export function reloadLists(): Promise<void> {
  loading = basketApi
    .lists()
    .then(set)
    .catch(() => set(lists ?? []))
    .finally(() => {
      loading = null
    })
  return loading
}

/** Forget everything (another account signs in in this tab). */
export function forgetLists(): void {
  set(null)
}

let timer = 0

/** The lists of this account, `null` while the first answer is on its way. */
export function useLists(): ListSummary[] | null {
  useEffect(() => {
    if (lists === null && !loading) void reloadLists()
  }, [])
  useLive(() => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => void reloadLists(), 150)
  })
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => lists,
  )
}

onAccountChange(() => {
  forgetLists()
  forgetLearned()
  forgetFavorites()
  closeLive()
})
