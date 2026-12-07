import type { Task } from '../types'

// JSONPlaceholder is a mock API: it accepts requests but never stores changes.
const BASE_URL = 'https://jsonplaceholder.typicode.com'
const LIMIT = 10

interface Todo {
  id: number
  title: string
  completed: boolean
}

// Maps a JSONPlaceholder todo onto the app's task model.
function toTask(todo: Todo): Task {
  return {
    id: String(todo.id),
    title: todo.title,
    description: '',
    priority: 'medium',
    completed: todo.completed,
  }
}

// Fetches the initial tasks.
export async function getTasks(signal?: AbortSignal): Promise<Task[]> {
  const response = await fetch(`${BASE_URL}/todos?_limit=${LIMIT}`, { signal })
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`)
  }
  const data: Todo[] = await response.json()
  return data.map(toTask)
}
