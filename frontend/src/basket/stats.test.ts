import type { Purchase } from './api'
import { bought, change, doings, larger, niceTop, perMonth, perWeekday, review, sameSpanBefore, things, weekdaysBy } from './stats'

const p = (at: Date, label: string, extra: Partial<Purchase> = {}): Purchase => ({
  at: at.toISOString(), item: '', variant: '', label, own_label: true, icon: 'other', cat: 'other', qty: null, unit: '', by: 1, ...extra,
})

describe('the statistics of a list', () => {
  const list = bought([
    p(new Date(2025, 2, 3), 'Milch', { item: 'milk', qty: 1, unit: 'l' }),
    p(new Date(2026, 0, 5), 'Milch', { item: 'milk', qty: 2, unit: 'l' }),
    p(new Date(2026, 0, 5), 'Brot', { item: 'bread' }),
    p(new Date(2026, 3, 6), 'milch', { item: 'milk', qty: 1, unit: 'l' }),
    p(new Date(2026, 3, 20), 'Luftballons'),
    p(new Date(2026, 6, 1), 'Milch', { item: 'milk', qty: 1, unit: 'l' }),
    p(new Date(2026, 6, 2), 'Luftballons'),
  ])
  const year = list.filter((x) => x.when.getFullYear() === 2026)

  it('counts the same thing together and sums its measure', () => {
    const ranked = things(year)
    expect(ranked[0]).toMatchObject({ count: 3, amount: { qty: 4, unit: 'l' }, months: 3 })
    expect(ranked.map((x) => x.count)).toEqual([3, 2, 1])
  })

  it('counts months and weekdays in local time, Monday first', () => {
    expect(perMonth(year)).toEqual([2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0])
    expect(perWeekday(year)[0]).toBe(4)
  })

  it('finds the highlights of a year', () => {
    const r = review(2026, year, list.filter((x) => x.when.getFullYear() === 2025), new Date(2026, 11, 31))
    expect(r.top?.sample.item).toBe('milk')
    expect(r.loyal?.months).toBe(3)
    expect(r.newcomers.map((x) => x.sample.label)).toEqual(['Luftballons'])
    expect(r.recordDay?.count).toBe(2)
    expect(r.pause?.days).toBe(91)
  })

  it('compares a running year with the same span before', () => {
    expect(sameSpanBefore(list, 2026, null, new Date(2026, 1, 1))).toHaveLength(0)
    expect(sameSpanBefore(list, 2026, null, new Date(2026, 5, 1))).toHaveLength(1)
    expect(change(12, 10)).toBe(20)
    expect(change(3, 0)).toBeNull()
    expect(larger(16500, 'g')).toEqual({ qty: 16.5, unit: 'kg' })
    expect([niceTop(3), niceTop(7), niceTop(23), niceTop(180)]).toEqual([3, 10, 25, 200])
  })
})

describe('who did what', () => {
  it('counts per person what was put on, bought and taken off, the most buying first', () => {
    const rows = doings([{ by: 1 }, { by: 2 }, { by: 2 }], [{ by: 1 }, { by: 1 }, { by: 2 }], [{ by: 1 }, { by: null }])
    expect(rows).toEqual([
      { key: '2', added: 1, bought: 2, removed: 0 },
      { key: '1', added: 2, bought: 1, removed: 1 },
      { key: '', added: 0, bought: 0, removed: 1 },
    ])
  })

  it('splits the weekdays by person', () => {
    const list = bought([
      { at: '2026-12-21T10:00:00', item: 'milk', variant: '', label: 'Milch', own_label: false, icon: 'milk', cat: 'dairy', qty: null, unit: '', by: 1 },
      { at: '2026-12-21T11:00:00', item: 'egg', variant: '', label: 'Eier', own_label: false, icon: 'egg', cat: 'dairy', qty: null, unit: '', by: 2 },
      { at: '2026-12-26T11:00:00', item: 'egg', variant: '', label: 'Eier', own_label: false, icon: 'egg', cat: 'dairy', qty: null, unit: '', by: 2 },
    ])
    expect(weekdaysBy(list, ['1', '2'])).toEqual([
      [1, 0, 0, 0, 0, 0, 0],
      [1, 0, 0, 0, 0, 1, 0],
    ])
  })
})
