import { describe, expect, it, vi } from 'vitest'
import { createAppStore } from '../../store/store'
import { createTestApi } from '../../test/renderApp'
import { fetchUsers, selectPartnerOf, selectUserById, selectUsersStatus } from './usersSlice'

describe('users slice', () => {
  it('loads users and finds the current user and partner', async () => {
    const store = createAppStore(createTestApi())

    await store.dispatch(fetchUsers())
    const state = store.getState()

    expect(selectUsersStatus(state)).toBe('succeeded')
    expect(selectUserById(state, 'maryum')?.name).toBe('Maryum')
    expect(selectPartnerOf(state, 'maryum')?.name).toBe('Ayesha')
    expect(selectPartnerOf(state, 'ayesha')?.name).toBe('Maryum')
  })

  it('stores an error when users cannot be loaded', async () => {
    const api = createTestApi()
    vi.spyOn(api, 'getUsers').mockRejectedValue(new Error('Offline'))
    const store = createAppStore(api)

    await store.dispatch(fetchUsers())

    expect(store.getState().users).toMatchObject({ status: 'failed', error: 'Offline' })
  })
})
