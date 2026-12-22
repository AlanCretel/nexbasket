/**
 * The numbers of a list's statistics, counted from its purchases in the reader's time zone: per month, day, weekday,
 * department and person, the things bought most, and the highlights of a year ("Jahresrückblick"). Pure functions;
 * `StatsPage.tsx` draws them.
 */
import type { Purchase } from './api'

export type Bought = Purchase & { when: Date }

const DAY = 86_400_000
const MEASURES = new Set(['g', 'kg', 'ml', 'l'])

export function bought(purchases: Purchase[]): Bought[] {
  return purchases.map((p) => ({ ...p, when: new Date(p.at) }))
}

/** Things count as the same when item, kind and words agree (as the list merges them). */
export function thingKey(p: Pick<Purchase, 'item' | 'variant' | 'label'>): string {
  return `${p.item}|${p.variant.toLowerCase()}|${p.label.toLowerCase()}`
}

export function dayKey(when: Date): string {
  return `${when.getFullYear()}-${when.getMonth()}-${when.getDate()}`
}

/** Monday first. */
export function weekday(when: Date): number {
  return (when.getDay() + 6) % 7
}

export function inYear<T extends { when: Date }>(list: T[], year: number): T[] {
  return list.filter((p) => p.when.getFullYear() === year)
}

export function inMonth<T extends { when: Date }>(list: T[], year: number, month: number): T[] {
  return list.filter((p) => p.when.getFullYear() === year && p.when.getMonth() === month)
}

/** Anything with a moment, read in the reader's time zone. */
export function dated<T extends { at: string }>(list: T[]): (T & { when: Date })[] {
  return list.map((one) => ({ ...one, when: new Date(one.at) }))
}

/** The colours of the people in a chart, in the order of the table (the first is the accent). */
export const PERSON_COLORS = ['var(--bar)', '#7fa7f5', '#5fc48a', '#c48ff0', '#e8b84a', '#ef7f9a']

export type Doing = { key: string; added: number; bought: number; removed: number }

/** Per person: how much each put on, bought and took off without buying, the most buying first. */
export function doings(boughtHere: { by: number | null }[], added: { by: number | null }[], removed: { by: number | null }[]): Doing[] {
  const out = new Map<string, Doing>()
  const of = (by: number | null) => {
    const key = String(by ?? '')
    if (!out.has(key)) out.set(key, { key, added: 0, bought: 0, removed: 0 })
    return out.get(key)!
  }
  for (const p of boughtHere) of(p.by).bought++
  for (const a of added) of(a.by).added++
  for (const r of removed) of(r.by).removed++
  return [...out.values()].sort((a, b) => b.bought - a.bought || b.added - a.added || a.key.localeCompare(b.key))
}

/** Per weekday (Monday first), the purchases of each person in `people`'s order. */
export function weekdaysBy(list: Bought[], people: string[]): number[][] {
  return people.map((key) => perWeekday(list.filter((p) => String(p.by ?? '') === key)))
}

export type Totals = { count: number; things: number; days: number }

export function totals(list: Bought[]): Totals {
  return { count: list.length, things: new Set(list.map(thingKey)).size, days: new Set(list.map((p) => dayKey(p.when))).size }
}

export type Thing = { key: string; sample: Bought; count: number; amount: { qty: number; unit: string } | null; months: number; last: Date }

/** The things bought, most first (then the newest first). `amount`: the sum when every purchase names a measure in
 *  the same unit (24 l of milk); pieces and packs say nothing the count does not. */
export function things(list: Bought[]): Thing[] {
  const groups = new Map<string, Bought[]>()
  for (const p of list) {
    const key = thingKey(p)
    groups.set(key, [...(groups.get(key) ?? []), p])
  }
  return [...groups.entries()]
    .map(([key, all]) => {
      const newest = all.reduce((a, b) => (b.when > a.when ? b : a))
      const unit = all[0].unit
      const measured = MEASURES.has(unit) && all.every((p) => p.unit === unit && p.qty)
      return {
        key,
        sample: newest,
        count: all.length,
        amount: measured ? larger(all.reduce((sum, p) => sum + (p.qty ?? 0), 0), unit) : null,
        months: new Set(all.map((p) => `${p.when.getFullYear()}-${p.when.getMonth()}`)).size,
        last: newest.when,
      }
    })
    .sort((a, b) => b.count - a.count || b.last.getTime() - a.last.getTime())
}

/** 16500 g read as 16.5 kg, 2500 ml as 2.5 l. */
export function larger(qty: number, unit: string): { qty: number; unit: string } {
  if (unit === 'g' && qty >= 1000) return { qty: Math.round(qty / 100) / 10, unit: 'kg' }
  if (unit === 'ml' && qty >= 1000) return { qty: Math.round(qty / 100) / 10, unit: 'l' }
  return { qty: Math.round(qty * 100) / 100, unit }
}

export function perMonth(list: Bought[]): number[] {
  const months = Array<number>(12).fill(0)
  for (const p of list) months[p.when.getMonth()]++
  return months
}

export function perDay(list: Bought[], days: number): number[] {
  const out = Array<number>(days).fill(0)
  for (const p of list) out[p.when.getDate() - 1]++
  return out
}

export function perWeekday(list: Bought[]): number[] {
  const out = Array<number>(7).fill(0)
  for (const p of list) out[weekday(p.when)]++
  return out
}

export function countBy(list: Bought[], of: (p: Bought) => string): { key: string; count: number }[] {
  const out = new Map<string, number>()
  for (const p of list) out.set(of(p), (out.get(of(p)) ?? 0) + 1)
  return [...out.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)
}

/** How many days of a span lie in the past: a running year counts up to today. */
export function daysOf(from: Date, to: Date, now = new Date()): number {
  const end = Math.min(to.getTime(), now.getTime())
  return Math.max(1, Math.round((end - from.getTime()) / DAY))
}

/** The same span a year (or a month) before, as far as the running one has come: January 1 to "today" a year ago. */
export function sameSpanBefore(list: Bought[], year: number, month: number | null, now = new Date()): Bought[] {
  const before = month === null ? inYear(list, year - 1) : month === 0 ? inMonth(list, year - 1, 11) : inMonth(list, year, month - 1)
  const running = month === null ? year === now.getFullYear() : year === now.getFullYear() && month === now.getMonth()
  if (!running) return before
  if (month === null) {
    const cut = new Date(year - 1, now.getMonth(), now.getDate() + 1)
    return before.filter((p) => p.when < cut)
  }
  return before.filter((p) => p.when.getDate() <= now.getDate())
}

/** The change in per cent, or null without anything to compare with. */
export function change(now: number, before: number): number | null {
  if (!before) return null
  return Math.round(((now - before) / before) * 100)
}

export type Review = {
  totals: Totals
  top: Thing | null
  /** Bought about every so many days (the top thing). */
  every: number | null
  bestMonth: { month: number; count: number } | null
  bestWeekday: { day: number; count: number } | null
  recordDay: { date: Date; count: number } | null
  loyal: Thing | null
  newcomers: Thing[]
  pause: { days: number; from: Date } | null
}

/** The highlights of a year; `before` is the year before (for what is new). */
export function review(year: number, list: Bought[], before: Bought[], now = new Date()): Review {
  const all = things(list)
  const top = all[0] ?? null
  const span = daysOf(new Date(year, 0, 1), new Date(year + 1, 0, 1), now)
  const months = perMonth(list)
  const best = months.reduce((a, count, month) => (count > a.count ? { month, count } : a), { month: -1, count: 0 })
  const days = perWeekday(list)
  const bestDay = days.reduce((a, count, day) => (count > a.count ? { day, count } : a), { day: -1, count: 0 })
  const perDate = new Map<string, { date: Date; count: number }>()
  for (const p of list) {
    const key = dayKey(p.when)
    const seen = perDate.get(key)
    perDate.set(key, { date: seen?.date ?? p.when, count: (seen?.count ?? 0) + 1 })
  }
  const record = [...perDate.values()].reduce<{ date: Date; count: number } | null>((a, b) => (!a || b.count > a.count ? b : a), null)
  const loyal = [...all].sort((a, b) => b.months - a.months || b.count - a.count)[0] ?? null
  const known = new Set(before.map(thingKey))
  const newcomers = before.length ? all.filter((thing) => thing.count >= 2 && !known.has(thing.key)).slice(0, 3) : []
  const dates = [...perDate.values()].map((d) => new Date(d.date.getFullYear(), d.date.getMonth(), d.date.getDate())).sort((a, b) => a.getTime() - b.getTime())
  let pause: { days: number; from: Date } | null = null
  for (let i = 1; i < dates.length; i++) {
    const gap = Math.round((dates[i].getTime() - dates[i - 1].getTime()) / DAY)
    if (gap > 1 && (!pause || gap > pause.days)) pause = { days: gap, from: dates[i - 1] }
  }
  return {
    totals: totals(list),
    top,
    every: top && top.count > 1 ? Math.max(1, Math.round(span / top.count)) : null,
    bestMonth: best.count ? best : null,
    bestWeekday: bestDay.count ? bestDay : null,
    recordDay: record && record.count > 1 ? record : null,
    loyal: loyal && loyal.months >= 3 ? loyal : null,
    newcomers,
    pause,
  }
}

/** A clean top for an axis: 1, 2, 5 × 10ⁿ. */
export function niceTop(value: number): number {
  if (value <= 4) return Math.max(1, Math.ceil(value))
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((f) => f * power >= value) ?? 10
  return step * power
}
