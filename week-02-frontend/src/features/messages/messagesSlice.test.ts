import { describe, expect, it, vi } from 'vitest'
import { createAppStore } from '../../store/store'
import { createTestApi, sampleMessages } from '../../test/renderApp'
import {
  actionErrorDismissed,
  deleteMessage,
  editMessage,
  fetchMessages,
  messagesReducer,
  selectActionError,
  selectConversation,
  sendMessage,
} from './messagesSlice'

const initialState = messagesReducer(undefined, { type: 'init' })

describe('messages reducer', () => {
  it('marks messages as loading while the request is pending', () => {
    const state = messagesReducer(initialState, fetchMessages.pending('req', undefined))
    expect(state.status).toBe('loading')
  })

  it('stores loaded messages sorted by creation time', () => {
    const reversed = [...sampleMessages].reverse()
    const state = messagesReducer(initialState, fetchMessages.fulfilled(reversed, 'req'))

    expect(state.status).toBe('succeeded')
    expect(state.ids).toEqual(['m1', 'm2'])
  })

  it('stores the error when loading fails', () => {
    const action = fetchMessages.rejected(new Error('Server down'), 'req')
    const state = messagesReducer(initialState, action)

    expect(state.status).toBe('failed')
    expect(state.error).toBe('Server down')
  })

  it('returns to idle instead of failing when a request is cancelled', () => {
    const action = fetchMessages.rejected(null, 'req', undefined, undefined)
    action.meta.aborted = true
    const state = messagesReducer({ ...initialState, status: 'loading' }, action)

    expect(state.status).toBe('idle')
    expect(state.error).toBeNull()
  })

  it('adds, edits and removes messages without mutating the previous state', () => {
    const loaded = messagesReducer(initialState, fetchMessages.fulfilled(sampleMessages, 'req'))
    const newMessage = { ...sampleMessages[0], id: 'm3', createdAt: '2026-12-09T10:00:00.000Z' }
    const draft = { senderId: 'ayesha', receiverId: 'maryum', content: 'x' }

    const added = messagesReducer(loaded, sendMessage.fulfilled(newMessage, 'req', draft))
    const edited = messagesReducer(
      added,
      editMessage.fulfilled({ ...newMessage, content: 'New text' }, 'req', {
        id: 'm3',
        content: 'New text',
      }),
    )
    const removed = messagesReducer(edited, deleteMessage.fulfilled('m1', 'req', 'm1'))

    expect(added.ids).toEqual(['m1', 'm2', 'm3'])
    expect(edited.entities.m3.content).toBe('New text')
    expect(removed.ids).toEqual(['m2', 'm3'])
    expect(loaded.ids).toEqual(['m1', 'm2'])
    expect(added.entities.m3.content).toBe('Hi Maryum!')
  })

  it('records a failed action and clears it when dismissed', () => {
    const failed = messagesReducer(
      initialState,
      deleteMessage.rejected(new Error('Not found'), 'req', 'm1'),
    )
    expect(failed.actionError).toBe('Not found')

    expect(messagesReducer(failed, actionErrorDismissed()).actionError).toBeNull()
  })
})

describe('message thunks', () => {
  it('trims the content and sets timestamps when sending and editing', async () => {
    const store = createAppStore(createTestApi([]))

    const sent = await store
      .dispatch(sendMessage({ senderId: 'maryum', receiverId: 'ayesha', content: '  Hey  ' }))
      .unwrap()
    const edited = await store
      .dispatch(editMessage({ id: sent.id, content: ' Hey there ' }))
      .unwrap()

    expect(sent.content).toBe('Hey')
    expect(sent.createdAt).toEqual(expect.any(String))
    expect(edited.content).toBe('Hey there')
    expect(edited.updatedAt).toEqual(expect.any(String))
  })

  it('does not request messages again once they are loaded', async () => {
    const api = createTestApi()
    const getMessages = vi.spyOn(api, 'getMessages')
    const store = createAppStore(api)

    await store.dispatch(fetchMessages())
    await store.dispatch(fetchMessages())

    expect(getMessages).toHaveBeenCalledTimes(1)
  })

  it('stores the error when an API call fails', async () => {
    const api = createTestApi()
    vi.spyOn(api, 'deleteMessage').mockRejectedValue(new Error('Server down'))
    const store = createAppStore(api)

    await store.dispatch(deleteMessage('m1'))

    expect(selectActionError(store.getState())).toBe('Server down')
  })
})

describe('selectConversation', () => {
  it('returns only messages between the two users', async () => {
    const outsider = {
      id: 'm9',
      senderId: 'sara',
      receiverId: 'maryum',
      content: 'Not here',
      createdAt: '2026-12-09T09:30:00.000Z',
    }
    const store = createAppStore(createTestApi([...sampleMessages, outsider]))
    await store.dispatch(fetchMessages())

    const conversation = selectConversation(store.getState(), 'maryum', 'ayesha')

    expect(conversation.map((message) => message.id)).toEqual(['m1', 'm2'])
    expect(selectConversation(store.getState(), 'ayesha', 'maryum')).toEqual(conversation)
  })
})
