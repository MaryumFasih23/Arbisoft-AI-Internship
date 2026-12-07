import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getTasks } from '../api/tasks'
import type { Task, TaskInput } from '../types'
import { TaskContext, type Status } from './tasks'

// Holds the task list and shares it with the rest of the app.
function TaskProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    // Loads the initial tasks, ignoring requests cancelled on unmount.
    async function load() {
      try {
        const data = await getTasks(controller.signal)
        // Keep any tasks the user added while the request was running.
        setTasks((current) => [...current, ...data])
        setStatus('success')
      } catch (err) {
        if (controller.signal.aborted) return
        setError(err instanceof Error ? err.message : 'Unknown error')
        setStatus('error')
      }
    }

    load()
    return () => controller.abort()
  }, [attempt])

  // Requests the initial tasks again after a failure.
  const retry = useCallback(() => {
    setStatus('loading')
    setError(null)
    setAttempt((count) => count + 1)
  }, [])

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
    () => ({ tasks, status, error, retry, addTask, toggleTask, deleteTask }),
    [tasks, status, error, retry, addTask, toggleTask, deleteTask],
  )

  return <TaskContext value={value}>{children}</TaskContext>
}

export default TaskProvider
