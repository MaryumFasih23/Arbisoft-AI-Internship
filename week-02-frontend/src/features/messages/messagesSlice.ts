import { createEntityAdapter, createSelector, createSlice, isRejected } from '@reduxjs/toolkit'
import { createAppThunk } from '../../store/hooks'
import type { LoadStatus } from '../../store/status'
import type { RootState } from '../../store/store'
import type { Message } from '../../types'

export const MAX_MESSAGE_LENGTH = 1000

const messagesAdapter = createEntityAdapter<Message>({
  sortComparer: (a, b) => a.createdAt.localeCompare(b.createdAt),
})

const initialState = messagesAdapter.getInitialState({
  status: 'idle' as LoadStatus,
  error: null as string | null,
  actionError: null as string | null,
})

export const fetchMessages = createAppThunk(
  'messages/fetchMessages',
  (_: void, { extra: api, signal }) => api.getMessages(signal),
  { condition: (_, { getState }) => getState().messages.status !== 'succeeded' },
)

export const sendMessage = createAppThunk(
  'messages/sendMessage',
  (draft: { senderId: string; receiverId: string; content: string }, { extra: api }) =>
    api.createMessage({
      ...draft,
      content: draft.content.trim(),
      createdAt: new Date().toISOString(),
    }),
)

export const editMessage = createAppThunk(
  'messages/editMessage',
  ({ id, content }: { id: string; content: string }, { extra: api }) =>
    api.updateMessage(id, { content: content.trim(), updatedAt: new Date().toISOString() }),
)

export const deleteMessage = createAppThunk(
  'messages/deleteMessage',
  async (id: string, { extra: api }) => {
    await api.deleteMessage(id)
    return id
  },
)

const messagesSlice = createSlice({
  name: 'messages',
  initialState,
  reducers: {
    actionErrorDismissed: (state) => {
      state.actionError = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchMessages.pending, (state) => {
        state.status = 'loading'
        state.error = null
      })
      .addCase(fetchMessages.fulfilled, (state, action) => {
        state.status = 'succeeded'
        messagesAdapter.setAll(state, action.payload)
      })
      .addCase(fetchMessages.rejected, (state, action) => {
        if (action.meta.aborted) {
          state.status = 'idle'
          return
        }
        state.status = 'failed'
        state.error = action.error.message ?? 'Could not load messages.'
      })
      .addCase(sendMessage.fulfilled, (state, action) => {
        messagesAdapter.addOne(state, action.payload)
        state.actionError = null
      })
      .addCase(editMessage.fulfilled, (state, action) => {
        messagesAdapter.upsertOne(state, action.payload)
        state.actionError = null
      })
      .addCase(deleteMessage.fulfilled, (state, action) => {
        messagesAdapter.removeOne(state, action.payload)
        state.actionError = null
      })
      .addMatcher(isRejected(sendMessage, editMessage, deleteMessage), (state, action) => {
        state.actionError = action.error.message ?? 'Something went wrong. Please try again.'
      })
  },
})

export const { actionErrorDismissed } = messagesSlice.actions
export const messagesReducer = messagesSlice.reducer

const { selectAll } = messagesAdapter.getSelectors((state: RootState) => state.messages)

export const selectMessagesStatus = (state: RootState) => state.messages.status
export const selectMessagesError = (state: RootState) => state.messages.error
export const selectActionError = (state: RootState) => state.messages.actionError

const selectUserId = (_: RootState, userId: string) => userId
const selectPartnerId = (_: RootState, _userId: string, partnerId: string) => partnerId

// Returns the messages exchanged between two users, recalculated only when messages change.
export const selectConversation = createSelector(
  [selectAll, selectUserId, selectPartnerId],
  (messages, userId, partnerId) =>
    messages.filter(
      (message) =>
        (message.senderId === userId && message.receiverId === partnerId) ||
        (message.senderId === partnerId && message.receiverId === userId),
    ),
)
