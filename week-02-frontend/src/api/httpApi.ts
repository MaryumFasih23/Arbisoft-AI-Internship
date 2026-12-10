import type { Message, MessageChanges, NewMessage, User } from '../types'
import type { MessengerApi } from './messengerApi'

// Sends a JSON request and throws a readable error for network or HTTP failures.
async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      ...options,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new Error('Could not reach the server. Check your connection and try again.', {
      cause: error,
    })
  }

  if (response.status === 404) {
    throw new Error('This message no longer exists.')
  }
  if (!response.ok) {
    throw new Error(`The server responded with status ${response.status}.`)
  }
  return response.json() as Promise<T>
}

// Creates an API client that talks to a REST backend such as JSON Server.
export function createHttpApi(baseUrl: string): MessengerApi {
  return {
    getUsers: (signal) => request<User[]>(`${baseUrl}/users`, { signal }),

    getMessages: (signal) => request<Message[]>(`${baseUrl}/messages`, { signal }),

    createMessage: (message: NewMessage) =>
      request<Message>(`${baseUrl}/messages`, {
        method: 'POST',
        body: JSON.stringify(message),
      }),

    updateMessage: (id: string, changes: MessageChanges) =>
      request<Message>(`${baseUrl}/messages/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(changes),
      }),

    deleteMessage: async (id: string) => {
      await request<unknown>(`${baseUrl}/messages/${id}`, { method: 'DELETE' })
    },
  }
}
