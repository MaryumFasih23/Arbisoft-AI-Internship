import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import TaskForm from './TaskForm'

// Renders the form with a mocked submit handler.
function setup() {
  const onSubmit = vi.fn()
  render(<TaskForm onSubmit={onSubmit} />)
  return { onSubmit, user: userEvent.setup() }
}

describe('TaskForm', () => {
  it('blocks submission and focuses the title when it is empty', async () => {
    const { onSubmit, user } = setup()

    await user.type(screen.getByLabelText('Title'), '   ')
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    const title = screen.getByLabelText('Title')
    expect(screen.getByText('Title is required.')).toBeInTheDocument()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(title).toHaveAccessibleDescription('Title is required.')
    expect(title).toHaveFocus()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rejects a short title, a long description and a past due date', async () => {
    const { onSubmit, user } = setup()

    await user.type(screen.getByLabelText('Title'), 'ab')
    await user.click(screen.getByLabelText(/Description/))
    await user.paste('x'.repeat(501))
    await user.type(screen.getByLabelText(/Due date/), '2000-01-01')
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    expect(screen.getByText('Title must be at least 3 characters.')).toBeInTheDocument()
    expect(screen.getByText('Description must be 500 characters or fewer.')).toBeInTheDocument()
    expect(screen.getByText('Due date cannot be in the past.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('clears an error once the field is fixed', async () => {
    const { user } = setup()

    await user.click(screen.getByRole('button', { name: 'Create task' }))
    expect(screen.getByText('Title is required.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Title'), 'Write report')
    expect(screen.queryByText('Title is required.')).not.toBeInTheDocument()
  })

  it('submits trimmed values when the form is valid', async () => {
    const { onSubmit, user } = setup()

    await user.type(screen.getByLabelText('Title'), '  Write report  ')
    await user.type(screen.getByLabelText(/Description/), 'Weekly summary')
    await user.selectOptions(screen.getByLabelText('Priority'), 'high')
    await user.click(screen.getByRole('button', { name: 'Create task' }))

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Write report',
      description: 'Weekly summary',
      priority: 'high',
      dueDate: undefined,
    })
  })
})
