import { useState, type ChangeEvent, type FormEvent } from 'react'
import { priorities, type Priority, type TaskInput } from '../types'
import { validateTask } from '../utils/validate'

interface Props {
  onSubmit: (input: TaskInput) => void
}

interface FormValues {
  title: string
  description: string
  priority: Priority
  dueDate: string
}

const initialValues: FormValues = { title: '', description: '', priority: 'medium', dueDate: '' }

// Converts raw form values into task input.
function toInput(values: FormValues): TaskInput {
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    priority: values.priority,
    dueDate: values.dueDate || undefined,
  }
}

// Form for creating a task.
function TaskForm({ onSubmit }: Props) {
  const [values, setValues] = useState(initialValues)
  const [submitted, setSubmitted] = useState(false)

  // Errors only show after the first submit, then update as the user types.
  const errors = submitted ? validateTask(toInput(values)) : {}

  // Updates the field that changed.
  function handleChange(
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
  }

  // Submits the task if the form is valid, otherwise focuses the first invalid field.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)

    const input = toInput(values)
    const invalid = Object.keys(validateTask(input))
    if (invalid.length > 0) {
      document.getElementById(invalid[0])?.focus()
      return
    }

    onSubmit(input)
  }

  // Returns the accessibility props for a field.
  function fieldProps(name: keyof TaskInput) {
    return {
      id: name,
      name,
      'aria-invalid': Boolean(errors[name]),
      'aria-describedby': errors[name] ? `${name}-error` : undefined,
    }
  }

  // Renders the error message for a field.
  function fieldError(name: keyof TaskInput) {
    return (
      errors[name] && (
        <p id={`${name}-error`} className="error">
          {errors[name]}
        </p>
      )
    )
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="title">Title</label>
        <input {...fieldProps('title')} value={values.title} onChange={handleChange} />
        {fieldError('title')}
      </div>

      <div className="field">
        <label htmlFor="description">
          Description <span className="optional">(optional)</span>
        </label>
        <textarea
          {...fieldProps('description')}
          rows={4}
          value={values.description}
          onChange={handleChange}
        />
        {fieldError('description')}
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor="priority">Priority</label>
          <select {...fieldProps('priority')} value={values.priority} onChange={handleChange}>
            {priorities.map((priority) => (
              <option key={priority} value={priority}>
                {priority[0].toUpperCase() + priority.slice(1)}
              </option>
            ))}
          </select>
          {fieldError('priority')}
        </div>

        <div className="field">
          <label htmlFor="dueDate">
            Due date <span className="optional">(optional)</span>
          </label>
          <input
            {...fieldProps('dueDate')}
            type="date"
            value={values.dueDate}
            onChange={handleChange}
          />
          {fieldError('dueDate')}
        </div>
      </div>

      <button type="submit" className="button">
        Create task
      </button>
    </form>
  )
}

export default TaskForm
