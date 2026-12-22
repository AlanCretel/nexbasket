// @vitest-environment jsdom
/**
 * My account › Notifications: the ways nexbasket has (the mail address, the app on the phone), then the switch of the
 * mail when somebody shares a list (module teilen): on until switched off, saved at the account, put back when the
 * server refuses, with a sentence where no mail can go out yet.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

import type { Me } from '../../api/client'
import i18n from '../../i18n'

const state = vi.hoisted(() => ({ me: null as Me | null, sent: [] as boolean[], refuse: false }))

vi.mock('../../state/auth', () => ({
  useAuth: () => ({
    me: state.me,
    setMe: (next: Me) => {
      state.me = next
    },
  }),
}))

vi.mock('../../api/client', async (original) => {
  const real = await original<typeof import('../../api/client')>()
  return {
    ...real,
    authApi: {
      ...real.authApi,
      shareMail: async (on: boolean) => {
        state.sent.push(on)
        if (state.refuse) throw new real.ApiError(500, 'internal_error')
        return { ...state.me!, share_mail: on }
      },
    },
  }
})

const { NotificationsArea } = await import('./NotificationsArea')

const account = (change: Partial<Me> = {}) =>
  ({ id: 3, name: 'kim', display_name: 'Kim', email: 'kim@example.com', email_confirmed: true, role: 'member', mail_server: true, share_mail: true, ...change }) as unknown as Me

let root: Root
let box: HTMLDivElement

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  await i18n.changeLanguage('de')
  document.documentElement.lang = 'de'
  state.sent = []
  state.refuse = false
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
})

afterEach(async () => {
  act(() => root.unmount())
  box.remove()
  await i18n.changeLanguage('en')
  document.documentElement.lang = 'en'
})

async function show() {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <NotificationsArea />
      </MemoryRouter>,
    ),
  )
}

const mailSwitch = () => box.querySelector<HTMLInputElement>('[data-testid="share-mail"]')!

async function click(target: HTMLElement) {
  await act(async () => target.click())
  await act(async () => undefined)
}

describe('My account › Notifications', () => {
  it('shows the ways and the switch of the mail of a share', async () => {
    state.me = account()
    await show()
    expect(box.querySelector('[data-testid="notify-mail"]')?.textContent).toContain('kim@example.com')
    expect(box.querySelector('[data-testid="notify-devices"]')).not.toBeNull()
    expect(box.querySelector('#sharing')?.textContent).toContain('Wenn jemand etwas mit dir teilt')
    expect(mailSwitch().checked).toBe(true)
    expect(box.textContent).not.toContain('kein Mailserver')
  })

  it('saves switching it off and on again', async () => {
    state.me = account()
    await show()
    await click(mailSwitch())
    await show()
    expect(mailSwitch().checked).toBe(false)
    await click(mailSwitch())
    expect(state.sent).toEqual([false, true])
    expect(state.me?.share_mail).toBe(true)
  })

  it('puts the choice back when the server refuses it', async () => {
    state.me = account()
    state.refuse = true
    await show()
    await click(mailSwitch())
    await show()
    expect(mailSwitch().checked).toBe(true)
    expect(box.querySelector('[data-testid="share-mail-problem"]')?.textContent).not.toBe('')
    expect(box.querySelector('[data-testid="share-mail-problem"]')).not.toBeNull()
  })

  it('says why no mail comes: no mail server, or no address of the account', async () => {
    state.me = account({ mail_server: false })
    await show()
    expect(box.textContent).toContain('Auf diesem Server ist noch kein Mailserver eingerichtet')
    state.me = account({ email: '' })
    await show()
    expect(box.textContent).toContain('Dein Konto hat keine Mail-Adresse')
    expect(box.querySelector('[data-testid="notify-mail"]')).toBeNull()
    expect(box.querySelector('[data-testid="notify-mail-none"]')).not.toBeNull()
  })
})
