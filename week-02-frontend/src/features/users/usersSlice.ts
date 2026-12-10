import { createSlice } from '@reduxjs/toolkit'
import { createAppThunk } from '../../store/hooks'
import type { RootState } from '../../store/store'
import type { LoadStatus } from '../../store/status'
import type { User } from '../../types'

interface UsersState {
  list: User[]
  status: LoadStatus
  error: string | null
}

const initialState: UsersState = { list: [], status: 'idle', error: null }

export const fetchUsers = createAppThunk(
  'users/fetchUsers',
  (_: void, { extra: api, signal }) => api.getUsers(signal),
  {
    condition: (_, { getState }) => getState().users.status !== 'succeeded',
  },
)

const usersSlice = createSlice({
  name: 'users',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchUsers.pending, (state) => {
        state.status = 'loading'
        state.error = null
      })
      .addCase(fetchUsers.fulfilled, (state, action) => {
        state.status = 'succeeded'
        state.list = action.payload
      })
      .addCase(fetchUsers.rejected, (state, action) => {
        if (action.meta.aborted) {
          state.status = 'idle'
          return
        }
        state.status = 'failed'
        state.error = action.error.message ?? 'Could not load profiles.'
      })
  },
})

export const usersReducer = usersSlice.reducer

export const selectUsers = (state: RootState) => state.users.list
export const selectUsersStatus = (state: RootState) => state.users.status
export const selectUsersError = (state: RootState) => state.users.error

export const selectUserById = (state: RootState, userId: string | undefined) =>
  state.users.list.find((user) => user.id === userId)

export const selectPartnerOf = (state: RootState, userId: string | undefined) =>
  state.users.list.find((user) => user.id !== userId)
