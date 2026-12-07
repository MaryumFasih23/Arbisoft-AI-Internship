import type { Task } from '../types'

interface Props {
  task: Task
  onToggle: (id: string) => void
  onDelete: (id: string) => void
}

// Formats a YYYY-MM-DD date for display.
function formatDate(date: string) {
  return new Date(date).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
}

// Shows a single task with its actions.
function TaskItem({ task, onToggle, onDelete }: Props) {
  return (
    <li className={task.completed ? 'task done' : 'task'}>
      <input
        type="checkbox"
        checked={task.completed}
        onChange={() => onToggle(task.id)}
        aria-label={`Mark "${task.title}" as ${task.completed ? 'pending' : 'completed'}`}
      />
      <div className="task-body">
        <h2>{task.title}</h2>
        {task.description && <p>{task.description}</p>}
        <div className="task-meta">
          <span className={`badge ${task.priority}`}>{task.priority}</span>
          {task.dueDate && <time dateTime={task.dueDate}>Due {formatDate(task.dueDate)}</time>}
        </div>
      </div>
      <button
        type="button"
        className="button subtle"
        onClick={() => onDelete(task.id)}
        aria-label={`Delete "${task.title}"`}
      >
        Delete
      </button>
    </li>
  )
}

export default TaskItem
