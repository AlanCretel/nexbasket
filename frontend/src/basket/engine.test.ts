import { describe, expect, it } from 'vitest'

import { ITEMS, parse, qtyText, suggest, view } from './engine'

const top = (q: string, learned = {}) => suggest(q, learned)

// Loaded by name at run time: the app's TypeScript knows no node types. vitest runs in the app's frontend/ folder.
const fsName = 'node:fs'
const fs = (await import(/* @vite-ignore */ fsName)) as { existsSync: (path: string) => boolean }

describe('recognition', () => {
  it('finds the item in a compound word and keeps the word as typed', () => {
    const d = top('Schimmelkäse').list[0]
    expect([d.item, d.variant, d.icon, d.label]).toEqual(['cheese', 'Blauschimmel', 'bluecheese', 'Schimmelkäse'])
    const goat = top('Ziegenkäse').list[0]
    expect([goat.item, goat.how, goat.own_label]).toEqual(['cheese', 'compound', true])
  })

  it('reads "Toastbrot" and "Brot Toast" alike', () => {
    for (const q of ['Toastbrot', 'Brot Toast']) {
      const d = top(q).list[0]
      expect([d.item, d.variant, d.icon]).toEqual(['bread', 'Toastbrot', 'toast'])
      expect(view(d, 'de').label).toBe('Toastbrot')
    }
  })

  it('corrects a typo and prefers the item word', () => {
    expect(top('Joghurd').list[0].item).toBe('yogurt')
    const d = top('3 Paprika rot').list[0]
    expect([d.item, d.variant, d.qty]).toEqual(['pepper', 'rot', 3])
    expect(view(d, 'de')).toMatchObject({ label: 'Paprika', sub: 'rot' })
  })

  it('takes quantity, unit and store along', () => {
    const d = top('2l Hafermilch @Lidl').list[0]
    expect([d.item, d.variant, d.qty, d.unit, d.store]).toEqual(['milk', 'Hafermilch', 2, 'l', 'Lidl'])
    expect(qtyText(d, 'de')).toBe('2 l')
    expect(parse('500 g Hack')).toMatchObject({ name: 'Hack', qty: 500, unit: 'g' })
    expect(view(d, 'en').label).toBe('Oat milk')
  })

  it('leaves the unknown free and learns it', () => {
    const s = top('Kinderriegel')
    expect(s.free).toBe(true)
    const learned = { kinderriegel: { item: 'chocolate', variant: '', icon: 'chocolate', cat: 'sweets' } }
    const d = top('Kinderriegel', learned).list[0]
    expect([d.item, d.how, d.label]).toEqual(['chocolate', 'learned', 'Kinderriegel'])
  })

  it('understands English', () => {
    expect(top('blue cheese').list[0].variant).toBe('Blauschimmel')
  })

  it('keeps the words of a kind that moved to an item of its own', () => {
    const old = { item: 'petfood', variant: 'Katzenfutter', label: 'Katzenfutter', own_label: false, icon: 'petfood', cat: 'household' }
    expect(view(old, 'de').label).toBe('Katzenfutter')
    expect(top('Katzenfutter').list[0].item).toBe('catfood')
  })

  it('knows the drugstore, the cleaning shelf and the pets', () => {
    expect(top('Waschmittel color').list[0]).toMatchObject({ item: 'laundry', variant: 'Colorwaschmittel', cat: 'cleaning' })
    expect(top('Batterien AA').list[0].variant).toBe('Mignon (AA)')
    expect(top('Batterien AAA').list[0].variant).toBe('Micro (AAA)')
    expect(top('Hundefutter trocken').list[0]).toMatchObject({ item: 'dogfood', variant: 'Trockenfutter', cat: 'pets' })
    expect(top('Deo Roller').list[0]).toMatchObject({ item: 'deodorant', variant: 'Roller', cat: 'care' })
    expect(top('Pommes').list[0]).toMatchObject({ item: 'fries', icon: 'fries', cat: 'frozen' })
  })

  it('knows what a household buys every week', () => {
    expect(top('Protein Pudding Schoko').list[0]).toMatchObject({ item: 'pudding', variant: 'Schoko', label: 'Pudding', cat: 'dairy' })
    expect(top('Proteinpudding Vanille').list[0]).toMatchObject({ item: 'pudding', variant: 'Vanille', cat: 'dairy' })
    expect(top('Proteinpudding').list[0]).toMatchObject({ item: 'pudding', variant: 'Proteinpudding' })
    expect(top('Skyr Natur').list[0]).toMatchObject({ item: 'skyr', variant: 'Natur', label: 'Skyr' })
    expect(top('Skyr Vanille').list[0]).toMatchObject({ item: 'skyr', variant: 'Vanille' })
    expect(top('Minitomaten').list[0]).toMatchObject({ item: 'tomato', variant: 'Minitomaten', label: 'Minitomaten' })
    expect(top('Chicken Bites').list[0]).toMatchObject({ item: 'chicken', variant: 'Chicken Bites', label: 'Chicken Bites' })
    expect(top('Pizza Baguettes').list[0]).toMatchObject({ item: 'pizza', variant: 'Pizzabaguettes', cat: 'frozen' })
    expect(top('Sandwich Käse').list[0]).toMatchObject({ item: 'cheese', variant: 'Sandwichkäse' })
    expect(top('Mortadella').list[0]).toMatchObject({ item: 'sausage', variant: 'Mortadella' })
    expect(top('Frikandel').list[0]).toMatchObject({ item: 'frozen', variant: 'Frikandel', icon: 'sausage' })
    expect(top('Margerine').list[0]).toMatchObject({ item: 'butter', variant: 'Margarine' })
  })

  it('has a picture for every item and kind', () => {
    const icons = new Set(ITEMS.flatMap((it) => [it.icon, ...it.v.map((v) => v.icon || it.icon)]))
    const missing = [...icons].filter((name) => !fs.existsSync(`public/food/${name}.svg`))
    expect(missing).toEqual([])
  })
})
