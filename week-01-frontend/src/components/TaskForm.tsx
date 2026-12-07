import { useState, type ChangeEvent, type FormEvent } from 'react'
import { priorities, type Priority, type TaskInput } from '../types'

interface Props {
  onSubmit: (input: TaskInput) => void
}

const initialValues = { title: '', description: '', priority: 'medium' as Priority, dueDate: '' }

// Form for creating a task.
function TaskForm({ onSubmit }: Props) {
  const [values, setValues] = useState(initialValues)

  // Updates the field that changed.
  function handleChange(
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) {
    setValues({ ...values, [event.target.name]: event.target.value })
  }

  // Submits the trimmed form values.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit({
      title: values.title.trim(),
      description: values.description.trim(),
      priority: values.priority,
      dueDate: values.dueDate || undefined,
    })
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="title">Title</label>
        <input id="title" name="title" value={values.title} onChange={handleChange} />
      </div>

      <div className="field">
        <label htmlFor="description">Description</label>
        <textarea
          id="description"
          name="description"
          rows={4}
          value={values.description}
          onChange={handleChange}
        />
      </div>

      <div className="field-row">
        <div className="field">
          <label htmlFor="priority">Priority</label>
          <select id="priority" name="priority" value={values.priority} onChange={handleChange}>
            {priorities.map((priority) => (
              <option key={priority} value={priority}>
                {priority[0].toUpperCase() + priority.slice(1)}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label htmlFor="dueDate">
            Due date <span className="optional">(optional)</span>
          </label>
          <input
            id="dueDate"
            name="dueDate"
            type="date"
            value={values.dueDate}
            onChange={handleChange}
          />
        </div>
      </div>

      <button type="submit" className="button">
        Create task
      </button>
    </form>
  )
}

export default TaskForm
