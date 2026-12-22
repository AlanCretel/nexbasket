import { useId } from 'react'
import { useTheme } from '../lib/useTheme'

/** The two looks of the mark "Korb" (Paprika): the tile with its fine border, the basket in a gradient with its
 * handle, the weave cut free in the tile's colour. */
// eslint-disable-next-line react-refresh/only-export-components
export const LOGO_COLORS = {
  light: { tile: '#ffffff', border: '#c2571a', borderOpacity: 0.35, from: '#f6a87a', mid: '#e0743a', to: '#a84a12' },
  dark: { tile: '#1a120d', border: '#f0874f', borderOpacity: 0.45, from: '#f9c3a1', mid: '#f0874f', to: '#b8541f' },
} as const

/** A shopping basket with its handle: the mark of nexbasket, in the look of the app (light or dark). */
export function BasketMark({ size = 32, title }: { size?: number; title?: string }) {
  const theme = useTheme()
  const look = LOGO_COLORS[theme]
  const gradient = 'nb-basket-' + useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} data-testid="logo-mark" data-look={theme}>
      <defs>
        <linearGradient id={gradient} x1="10" y1="12" x2="54" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={look.from} />
          <stop offset="0.5" stopColor={look.mid} />
          <stop offset="1" stopColor={look.to} />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="16" fill={look.tile} />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="15.3" fill="none" stroke={look.border} strokeOpacity={look.borderOpacity} strokeWidth="1.5" />
      <path d="M21 27c0-9 4.5-14 11-14s11 5 11 14" fill="none" stroke={`url(#${gradient})`} strokeWidth="4" strokeLinecap="round" />
      <path d="M10 27h44l-4.6 21.2A4 4 0 0 1 45.5 51h-27a4 4 0 0 1-3.9-2.8z" fill={`url(#${gradient})`} />
      {size > 20 && <path d="M23.5 33.5l1.2 11.5M32 33.5v11.5M40.5 33.5l-1.2 11.5" stroke={look.tile} strokeWidth="2.6" strokeLinecap="round" />}
    </svg>
  )
}

export const LogoMark = BasketMark

/** The mark with the name, written as the family writes it: NEX in the text's color, BASKET in the accent as text. */
export function Logo({ size = 32, withWordmark = false }: { size?: number; withWordmark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BasketMark size={size} title={withWordmark ? undefined : 'nexbasket'} />
      {withWordmark && <Wordmark />}
    </span>
  )
}

export function Wordmark({ className = 'text-base' }: { className?: string }) {
  return (
    <span className={className + ' font-extrabold tracking-[-0.01em] text-mist-100'} data-testid="wordmark" aria-label="nexbasket">
      <span aria-hidden>NEX</span>
      <span aria-hidden className="nn-wordmark-accent">
        BASKET
      </span>
    </span>
  )
}
