import { describe, expect, it } from 'vitest'
import { createTestApi, sampleMessages } from '../test/renderApp'

describe('localApi', () => {
  it('starts with the seed messages', async () => {
    expect(await createTestApi().getMessages()).toEqual(sampleMessages)
  })

  it('keeps created, edited and deleted messages after a reload', async () => {
    const api = createTestApi()
    const created = await api.createMessage({
      senderId: 'maryum',
      receiverId: 'ayesha',
      content: 'Saved?',
      createdAt: '2026-12-10T10:00:00.000Z',
    })
    await api.updateMessage('m1', { content: 'Changed', updatedAt: '2026-12-10T10:01:00.000Z' })
    await api.deleteMessage('m2')

    const reloaded = await createTestApi([]).getMessages()

    expect(reloaded.map((message) => message.content)).toEqual(['Changed', 'Saved?'])
    expect(reloaded[1].id).toBe(created.id)
  })

  it('rejects changes to a message that does not exist', async () => {
    await expect(createTestApi().deleteMessage('missing')).rejects.toThrow('no longer exists')
  })
})
