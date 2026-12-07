export type Priority = 'low' | 'medium' | 'high'

export interface Task {
  id: string
  title: string
  description: string
  priority: Priority
  dueDate?: string
  completed: boolean
}

export type TaskInput = Omit<Task, 'id' | 'completed'>
