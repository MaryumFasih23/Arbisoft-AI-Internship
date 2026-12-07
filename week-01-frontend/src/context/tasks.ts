import { createContext, useContext } from 'react'
import type { Task, TaskInput } from '../types'

export type Status = 'loading' | 'success' | 'error'

interface TaskContextValue {
  tasks: Task[]
  status: Status
  error: string | null
  retry: () => void
  addTask: (input: TaskInput) => void
  toggleTask: (id: string) => void
  deleteTask: (id: string) => void
}

export const TaskContext = createContext<TaskContextValue | null>(null)

// Returns the shared task state and actions.
export function useTasks() {
  const context = useContext(TaskContext)
  if (!context) throw new Error('useTasks must be used inside TaskProvider')
  return context
}
