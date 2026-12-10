import { configureStore } from '@reduxjs/toolkit'
import type { MessengerApi } from '../api/messengerApi'
import { messagesReducer } from '../features/messages/messagesSlice'
import { usersReducer } from '../features/users/usersSlice'

// Builds the store and injects the API into thunks, so tests can pass their own API.
export function createAppStore(api: MessengerApi) {
  return configureStore({
    reducer: {
      users: usersReducer,
      messages: messagesReducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware({ thunk: { extraArgument: api } }),
  })
}

export type AppStore = ReturnType<typeof createAppStore>
export type RootState = ReturnType<AppStore['getState']>
export type AppDispatch = AppStore['dispatch']
