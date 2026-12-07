import { describe, expect, it, vi } from 'vitest'
import { getTasks } from './tasks'

describe('getTasks', () => {
  it('requests a limited list and maps todos onto tasks', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json({ todos: [{ id: 7, todo: 'Water the plants', completed: true, userId: 3 }] }),
      )
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal

    const tasks = await getTasks(signal)

    expect(fetch).toHaveBeenCalledWith('https://dummyjson.com/todos?limit=10', { signal })
    expect(tasks).toEqual([
      { id: '7', title: 'Water the plants', description: '', priority: 'medium', completed: true },
    ])
  })

  it('throws when the server responds with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })))

    await expect(getTasks()).rejects.toThrow('Request failed with status 404')
  })
})
