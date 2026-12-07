export const priorities = ['low', 'medium', 'high'] as const

export type Priority = (typeof priorities)[number]

export interface Task {
  id: string
  title: string
  description: string
  priority: Priority
  dueDate?: string
  completed: boolean
}

export type TaskInput = Omit<Task, 'id' | 'completed'>
