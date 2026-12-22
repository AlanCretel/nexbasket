import { useEffect } from 'react'

/** The browser tab says where one is: "Ideen · nexbasket" instead of "nexbasket" on every page. */
export function pageTitle(text: string | null | undefined): string {
  const name = (text ?? '').trim()
  return name ? `${name} · nexbasket` : 'nexbasket'
}

export function useTitle(text: string | null | undefined): void {
  useEffect(() => {
    document.title = pageTitle(text)
  }, [text])
}
