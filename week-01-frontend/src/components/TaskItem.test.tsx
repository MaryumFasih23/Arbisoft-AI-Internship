import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Task } from '../types'
import TaskItem from './TaskItem'

const task: Task = {
  id: '1',
  title: 'Review pull request',
  description: 'Check the routing changes',
  priority: 'high',
  dueDate: '2030-05-01',
  completed: false,
}

describe('TaskItem', () => {
  it('renders the task details', () => {
    render(<TaskItem task={task} onToggle={vi.fn()} onDelete={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Review pull request' })).toBeInTheDocument()
    expect(screen.getByText('Check the routing changes')).toBeInTheDocument()
    expect(screen.getByText('high')).toBeInTheDocument()
    expect(screen.getByText(/^Due /)).toHaveAttribute('datetime', '2030-05-01')
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })

  it('calls the handlers with the task id', async () => {
    const onToggle = vi.fn()
    const onDelete = vi.fn()
    const user = userEvent.setup()
    render(<TaskItem task={task} onToggle={onToggle} onDelete={onDelete} />)

    await user.click(
      screen.getByRole('checkbox', { name: 'Mark "Review pull request" as completed' }),
    )
    await user.click(screen.getByRole('button', { name: 'Delete "Review pull request"' }))

    expect(onToggle).toHaveBeenCalledWith('1')
    expect(onDelete).toHaveBeenCalledWith('1')
  })
})
