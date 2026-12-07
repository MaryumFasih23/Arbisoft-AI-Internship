import type { Task } from '../types'

// DummyJSON is a mock API: it accepts requests but never stores changes.
const BASE_URL = 'https://dummyjson.com'
const LIMIT = 10

interface Todo {
  id: number
  todo: string
  completed: boolean
}

// Maps a DummyJSON todo onto the app's task model.
function toTask(todo: Todo): Task {
  return {
    id: String(todo.id),
    title: todo.todo,
    description: '',
    priority: 'medium',
    completed: todo.completed,
  }
}

// Fetches the initial tasks.
export async function getTasks(signal?: AbortSignal): Promise<Task[]> {
  const response = await fetch(`${BASE_URL}/todos?limit=${LIMIT}`, { signal })
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`)
  }
  const data: { todos: Todo[] } = await response.json()
  return data.todos.map(toTask)
}
