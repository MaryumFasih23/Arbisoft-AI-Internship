import type { Message, MessageChanges, NewMessage, User } from '../types'

export interface MessengerApi {
  getUsers(signal?: AbortSignal): Promise<User[]>
  getMessages(signal?: AbortSignal): Promise<Message[]>
  createMessage(message: NewMessage): Promise<Message>
  updateMessage(id: string, changes: MessageChanges): Promise<Message>
  deleteMessage(id: string): Promise<void>
}
