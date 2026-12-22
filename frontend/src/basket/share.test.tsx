// @vitest-environment jsdom
/**
 * Sharing a list in the page (module teilen): the owner's menu and button open the module's dialog, which asks the
 * routes of a list; a member gets no dialog but "Verlassen …", asked first, and is led away from the open list.
 */
import { act, Fragment, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'

import i18n from '../i18n'
import { AuthProvider, useAuth } from '../state/auth'
import type { ListSummary } from './api'
import { ListPage } from './ListPage'
import { forgetLists } from './store'

const MEMBERS = [
  { id: 1, name: 'olga', display_name: 'Olga', avatar_at: null, role: 'owner' as const },
  { id: 2, name: 'finn', display_name: 'Finn', avatar_at: null, role: 'edit' as const },
]
const person = (id: number, name: string) => ({ id, name, picture: null, letter: name[0], hue: 10, color: null })

let role: ListSummary['role']
let refuse: boolean
let calls: { path: string; method: string; body?: unknown }[]
let root: Root
let box: HTMLDivElement

const list = () => ({ id: 7, name: 'Groceries', icon: '', color: '', role, open: 0, new: 0, preview: [], members: MEMBERS, created_at: '2026-01-01T00:00:00Z' })

function answer(path: string, method: string): [number, unknown] {
  if (method === 'DELETE') return refuse ? [404, { detail: { code: 'share_not_found', message: 'Not found.' } }] : [204, null]
  if (path === '/api/setup') return [200, { needs_setup: false, signed_in: true, version: '0.1.0', min_password: 12 }]
  if (path === '/api/auth/me') return [200, { id: role === 'owner' ? 1 : 2, name: 'me', display_name: 'Me', role: 'member', language: '', version: '0.1.0', whats_new_seen: '0.1.0' }]
  if (path === '/api/lists') return [200, [list()]]
  if (path === '/api/lists/7') return [200, { ...list(), seen_at: null, entries: [], recent: [], often: [], items: [], removed: [] }]
  if (path === '/api/sharing/people') return [200, { people: [person(2, 'Finn'), person(3, 'Ana')] }]
  if (path.startsWith('/api/sharing/list/7'))
    return [200, {
      thing: { kind: 'list', id: 7, name: 'Groceries' }, levels: ['read', 'edit'], default_level: 'edit', options: [], owner: person(1, 'Olga'),
      people: [{ person: person(2, 'Finn'), level: 'edit', since: '2026-01-01T00:00:00Z', options: {} }],
      me: { id: 1, level: 'owner', operator: false, may_leave: false, leave_refused: 'share_owner' },
      guest: { offered: false, allowed: false, password: false, options: [], link: null },
    }]
  return [200, []]
}

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  refuse = false
  calls = []
  vi.stubGlobal('EventSource', class { close() {} })
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).split('?')[0]
    const method = init?.method ?? 'GET'
    calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const [status, body] = answer(path, method)
    return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }))
  forgetLists()
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
  await i18n.changeLanguage('en')
})

afterEach(() => {
  act(() => root.unmount())
  box.remove()
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
})

async function settle() {
  for (let i = 0; i < 20; i++) await act(async () => await Promise.resolve())
}

/** As the app does it: the pages stand only once somebody is signed in, drawn anew for every account. */
function SignedIn({ children }: { children: ReactNode }) {
  const { me } = useAuth()
  return me ? <Fragment key={me.id}>{children}</Fragment> : null
}

async function open(as: ListSummary['role']) {
  role = as
  window.history.replaceState(null, '', '/l/7')
  await act(async () =>
    root.render(
      <AuthProvider>
        <SignedIn>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<p data-testid="start" />} />
              <Route path="/l/:listId" element={<ListPage />} />
            </Routes>
          </BrowserRouter>
        </SignedIn>
      </AuthProvider>,
    ),
  )
  await settle()
}

const $ = (testId: string) => document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
async function click(target: HTMLElement | null) {
  await act(async () => target!.click())
  await settle()
}
const sent = (method: string) => calls.filter((call) => call.method === method && call.path.startsWith('/api/sharing')).map(({ path, body }) => ({ path, body }))
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button, [role="alertdialog"] button')].find((entry) => entry.textContent?.trim() === name) ?? null

describe('the owner of a list', () => {
  it.each(['share', 'list-menu-share'])('opens the module\'s dialog from "%s" and shares with a tap', async (from) => {
    await open('owner')
    if (from !== 'share') await click($('list-more'))
    await click($(from))
    const dialog = $('share-dialog')!
    expect(dialog.textContent).toContain('Groceries')
    const ana = [...dialog.querySelectorAll('button')].find((entry) => entry.textContent?.includes('Ana') || entry.getAttribute('aria-label')?.includes('Ana'))
    const lists = calls.filter((call) => call.path === '/api/lists').length
    await click(ana ?? null)
    expect(sent('PUT')).toEqual([{ path: '/api/sharing/list/7/people/3', body: { level: 'edit' } }])
    // The sidebar and the faces on the page read the lists anew.
    expect(calls.filter((call) => call.path === '/api/lists').length).toBeGreaterThan(lists)
  })

  it('cannot leave its own list', async () => {
    await open('owner')
    await click($('list-more'))
    expect($('list-menu-leave')).toBeNull()
  })
})

describe('a member of a list', () => {
  it('leaves after being asked and is led to the start', async () => {
    await open('edit')
    expect($('share')).toBeNull()
    await click($('list-more'))
    expect($('list-menu-share')).toBeNull()
    await click($('list-menu-leave'))
    expect(sent('DELETE')).toEqual([])
    expect($('leave-list')!.textContent).toContain('Groceries')
    await click(button('Leave'))
    expect(sent('DELETE')).toEqual([{ path: '/api/sharing/list/7/people/2', body: undefined }])
    expect(window.location.pathname).toBe('/')
  })

  it('stays, with the reason, when the server refuses', async () => {
    refuse = true
    await open('view')
    await click($('list-more'))
    await click($('list-menu-leave'))
    await click(button('Leave'))
    expect($('leave-list')).not.toBeNull()
    expect($('leave-list')!.textContent).toContain('This is no longer there, or you do not see it.')
    expect(window.location.pathname).toBe('/l/7')
  })
})
