import { describe, expect, it, vi } from 'vitest'
import { createHttpApi } from './httpApi'

const api = createHttpApi('http://api.test')

// Replaces fetch with a mock that answers with the given body and status.
function mockFetch(body: unknown, status = 200) {
  return vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify(body), { status }))
}

describe('httpApi', () => {
  it('gets users from /users', async () => {
    const fetchMock = mockFetch([{ id: 'maryum', name: 'Maryum', avatar: 'a.svg' }])

    const users = await api.getUsers()

    expect(fetchMock).toHaveBeenCalledWith('http://api.test/users', expect.anything())
    expect(users).toEqual([{ id: 'maryum', name: 'Maryum', avatar: 'a.svg' }])
  })

  it('passes the abort signal when getting messages', async () => {
    const fetchMock = mockFetch([])
    const controller = new AbortController()

    await api.getMessages(controller.signal)

    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/messages',
      expect.objectContaining({ signal: controller.signal }),
    )
  })

  it('posts a new message as JSON', async () => {
    const draft = {
      senderId: 'maryum',
      receiverId: 'ayesha',
      content: 'Hi',
      createdAt: '2026-12-10T10:00:00.000Z',
    }
    const fetchMock = mockFetch({ id: 'abc', ...draft }, 201)

    const created = await api.createMessage(draft)

    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/messages',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(draft) }),
    )
    expect(created.id).toBe('abc')
  })

  it('patches only the changed fields of a message', async () => {
    const changes = { content: 'Edited', updatedAt: '2026-12-10T10:05:00.000Z' }
    const fetchMock = mockFetch({ id: 'm1', ...changes })

    await api.updateMessage('m1', changes)

    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/messages/m1',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify(changes) }),
    )
  })

  it('deletes a message by id', async () => {
    const fetchMock = mockFetch({})

    await api.deleteMessage('m1')

    expect(fetchMock).toHaveBeenCalledWith(
      'http://api.test/messages/m1',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('rejects with the status code when the server fails', async () => {
    mockFetch({ error: 'boom' }, 500)

    await expect(api.getMessages()).rejects.toThrow('The server responded with status 500.')
  })

  it('explains a 404 as a message that no longer exists', async () => {
    mockFetch({ error: 'Not Found' }, 404)

    await expect(api.deleteMessage('gone')).rejects.toThrow('This message no longer exists.')
  })

  it('rejects with a friendly message when the server cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(api.getUsers()).rejects.toThrow('Could not reach the server')
  })
})
