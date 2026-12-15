import type { Message, User } from '../types'
import type { MessengerApi } from './messengerApi'

const STORAGE_KEY = 'messenger.messages'

// Creates a demo API that keeps messages in localStorage, for hosts without a backend.
export function createLocalApi(users: User[], seedMessages: Message[]): MessengerApi {
  // Reads saved messages, falling back to the seed data on first visit.
  function readMessages(): Message[] {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved ? (JSON.parse(saved) as Message[]) : seedMessages
  }

  // Saves the full message list so it survives page refreshes.
  function writeMessages(messages: Message[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(messages))
  }

  // Finds a message by id or fails the same way a REST API would with a 404.
  function findMessage(messages: Message[], id: string) {
    const message = messages.find((item) => item.id === id)
    if (!message) throw new Error('This message no longer exists.')
    return message
  }

  return {
    getUsers: async () => users,

    getMessages: async () => readMessages(),

    createMessage: async (draft) => {
      const message: Message = { id: crypto.randomUUID(), ...draft }
      writeMessages([...readMessages(), message])
      return message
    },

    updateMessage: async (id, changes) => {
      const messages = readMessages()
      const updated = { ...findMessage(messages, id), ...changes }
      writeMessages(messages.map((item) => (item.id === id ? updated : item)))
      return updated
    },

    deleteMessage: async (id) => {
      const messages = readMessages()
      findMessage(messages, id)
      writeMessages(messages.filter((item) => item.id !== id))
    },
  }
}
