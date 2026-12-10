export interface User {
  id: string
  name: string
  avatar: string
}

export interface Message {
  id: string
  senderId: string
  receiverId: string
  content: string
  createdAt: string
  updatedAt?: string
}

export type NewMessage = Omit<Message, 'id' | 'updatedAt'>

export type MessageChanges = Pick<Message, 'content' | 'updatedAt'>
