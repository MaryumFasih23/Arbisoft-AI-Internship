import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router'
import { createLocalApi } from '../api/localApi'
import type { MessengerApi } from '../api/messengerApi'
import App from '../App'
import { createAppStore } from '../store/store'
import type { Message, User } from '../types'

export const maryum: User = { id: 'maryum', name: 'Maryum', avatar: 'avatars/maryum.svg' }
export const ayesha: User = { id: 'ayesha', name: 'Ayesha', avatar: 'avatars/ayesha.svg' }

export const sampleMessages: Message[] = [
  {
    id: 'm1',
    senderId: 'ayesha',
    receiverId: 'maryum',
    content: 'Hi Maryum!',
    createdAt: '2026-12-09T09:00:00.000Z',
  },
  {
    id: 'm2',
    senderId: 'maryum',
    receiverId: 'ayesha',
    content: 'Hello Ayesha',
    createdAt: '2026-12-09T09:01:00.000Z',
  },
]

// Creates an in-browser API with known data, so every test starts from the same state.
export function createTestApi(messages: Message[] = sampleMessages) {
  return createLocalApi([maryum, ayesha], messages)
}

// Renders the whole app at a route with a fresh store.
export function renderApp(route = '/', api: MessengerApi = createTestApi()) {
  const store = createAppStore(api)
  const user = userEvent.setup()
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[route]}>
        <App />
      </MemoryRouter>
    </Provider>,
  )
  return { store, api, user }
}
