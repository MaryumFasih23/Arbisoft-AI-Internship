import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import TaskProvider from './context/TaskProvider'

const todos = {
  todos: [
    { id: 1, todo: 'Buy groceries', completed: false, userId: 1 },
    { id: 2, todo: 'Pay rent', completed: true, userId: 1 },
  ],
}

// Mocks fetch with the given responses, in order.
function mockFetch(...responses: Response[]) {
  const fetch = vi.fn()
  responses.forEach((response) => fetch.mockResolvedValueOnce(response))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

// Renders the full app at the given route.
function renderApp(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <TaskProvider>
        <App />
      </TaskProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

describe('App', () => {
  it('loads tasks from the API and filters them by status', async () => {
    mockFetch(Response.json(todos))
    const user = renderApp('/tasks')

    expect(screen.getByRole('status')).toHaveTextContent('Loading tasks')
    expect(await screen.findByText('Buy groceries')).toBeInTheDocument()
    expect(screen.getByText('Pay rent')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'completed' }))
    expect(screen.queryByText('Buy groceries')).not.toBeInTheDocument()
    expect(screen.getByText('Pay rent')).toBeInTheDocument()
  })

  it('shows an error when the request fails and recovers on retry', async () => {
    mockFetch(new Response(null, { status: 500 }), Response.json(todos))
    const user = renderApp('/tasks')

    expect(await screen.findByRole('alert')).toHaveTextContent('Request failed with status 500')

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Buy groceries')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows an empty state when there are no tasks', async () => {
    mockFetch(Response.json({ todos: [] }))
    renderApp('/tasks')

    expect(await screen.findByText('No tasks.')).toBeInTheDocument()
  })

  it('creates a task, toggles and deletes it, and keeps the dashboard in sync', async () => {
    mockFetch(Response.json(todos))
    const user = renderApp('/tasks/new')

    await user.type(screen.getByLabelText('Title'), 'Prepare demo')
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    const item = (await screen.findByRole('heading', { name: 'Prepare demo' })).closest('li')!
    await user.click(within(item).getByRole('checkbox'))
    expect(within(item).getByRole('checkbox')).toBeChecked()

    await user.click(screen.getByRole('link', { name: 'Dashboard' }))
    const stat = (label: string) => screen.getByRole('link', { name: label }).closest('div')!
    expect(stat('Total')).toHaveTextContent('3')
    expect(stat('Completed')).toHaveTextContent('2')

    await user.click(screen.getByRole('link', { name: 'Tasks' }))
    await user.click(screen.getByRole('button', { name: 'Delete "Prepare demo"' }))
    expect(screen.queryByText('Prepare demo')).not.toBeInTheDocument()
  })

  it('shows a fallback page for unknown routes', () => {
    mockFetch(Response.json({ todos: [] }))
    renderApp('/missing')

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})
