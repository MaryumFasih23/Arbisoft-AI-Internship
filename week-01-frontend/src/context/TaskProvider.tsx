import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { Task, TaskInput } from '../types'
import { TaskContext } from './tasks'

// Holds the task list and shares it with the rest of the app.
function TaskProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([])

  // Adds a new task to the top of the list.
  const addTask = useCallback((input: TaskInput) => {
    setTasks((current) => [{ ...input, id: crypto.randomUUID(), completed: false }, ...current])
  }, [])

  // Flips a task between pending and completed.
  const toggleTask = useCallback((id: string) => {
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, completed: !task.completed } : task)),
    )
  }, [])

  // Removes a task from the list.
  const deleteTask = useCallback((id: string) => {
    setTasks((current) => current.filter((task) => task.id !== id))
  }, [])

  const value = useMemo(
    () => ({ tasks, addTask, toggleTask, deleteTask }),
    [tasks, addTask, toggleTask, deleteTask],
  )

  return <TaskContext value={value}>{children}</TaskContext>
}

export default TaskProvider
