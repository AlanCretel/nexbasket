/** Small parts the shopping pages share. */
import type { ReactNode } from 'react'

import { Avatar } from '../components/Avatar'
import { SymbolMark } from '../vendor/nexui'
import type { Member } from './api'
import { colorOf, LIST_SYMBOL, symbolIcon } from './palette'

/** The icon of a thing: a food icon of the app's own set ("cheese"), or a symbol of the kit's catalogue in a colour
 *  (`l:gift:berry`, `l:party-popper:#e36fd8`), drawn on a soft tile of its colour so it stands among the food icons. */
export function FoodIcon({ name, size = 50, dim = false }: { name: string; size?: number; dim?: boolean }) {
  const symbol = symbolIcon(name)
  if (symbol) {
    const paint = colorOf(symbol.color) ?? 'var(--color-accent-400)'
    return (
      <span
        aria-hidden
        style={{
          width: size,
          height: size,
          flex: 'none',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: size * 0.28,
          background: `color-mix(in srgb, ${paint} 16%, transparent)`,
          ...(dim ? { filter: 'grayscale(.6)' } : {}),
        }}
      >
        <SymbolMark name={symbol.name} color={paint} size={Math.round(size * 0.56)} fallback="package" />
      </span>
    )
  }
  return (
    <img
      src={`/food/${encodeURIComponent(name || 'other')}.svg`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      draggable={false}
      style={{ width: size, height: size, flex: 'none', ...(dim ? { filter: 'grayscale(.6)' } : {}) }}
      onError={(event) => {
        const img = event.currentTarget
        if (!img.src.endsWith('/other.svg')) img.src = '/food/other.svg'
      }}
    />
  )
}

/** A thing's icon with the picture of the person who put it on the list, small at its lower corner (shared lists). */
export function AddedBy({ member, size, children }: { member?: Member; size: number; children: ReactNode }) {
  if (!member) return <>{children}</>
  const badge = Math.max(16, Math.round(size * 0.42))
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flex: 'none' }}>
      {children}
      <span
        title={member.display_name}
        style={{ position: 'absolute', right: -badge * 0.3, bottom: -badge * 0.2, borderRadius: '50%', border: '2px solid var(--sf)', display: 'flex', background: 'var(--sf)' }}
        data-testid="added-by"
      >
        <Avatar accountId={member.id} name={member.display_name} stamp={member.avatar_at} size={badge} />
      </span>
    </span>
  )
}

export function People({ members, size = 26 }: { members: Member[]; size?: number }) {
  return (
    <span style={{ display: 'flex' }} aria-hidden>
      {members.slice(0, 4).map((member, i) => (
        <span key={member.id} style={{ marginLeft: i ? -8 : 0, borderRadius: '50%', border: '2px solid var(--bg)', display: 'flex' }}>
          <Avatar accountId={member.id} name={member.display_name} stamp={member.avatar_at} size={size - 4} />
        </span>
      ))}
    </span>
  )
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '18px 4px 8px' }}>
        <h2 className="nb-sec">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}


/** The symbol of a list in its colour (lucide, from the ui kit); the default for a name the catalogue does not know. */
export function ListMark({ icon, color, size = 18 }: { icon: string; color: string; size?: number }) {
  return <SymbolMark name={icon} color={colorOf(color)} size={size} fallback={LIST_SYMBOL} />
}
