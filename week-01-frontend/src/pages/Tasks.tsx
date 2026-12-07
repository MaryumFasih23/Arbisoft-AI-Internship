import { Link, useSearchParams } from 'react-router'
import LoadStatus from '../components/LoadStatus'
import TaskItem from '../components/TaskItem'
import { useTasks } from '../context/tasks'

const filters = ['all', 'pending', 'completed'] as const
type Filter = (typeof filters)[number]

// Lists tasks with a status filter.
function Tasks() {
  const { tasks, status, toggleTask, deleteTask } = useTasks()
  const [params, setParams] = useSearchParams()
  const selected = params.get('status')
  const filter: Filter = filters.find((f) => f === selected) ?? 'all'

  const visible =
    filter === 'all' ? tasks : tasks.filter((task) => task.completed === (filter === 'completed'))

  return (
    <section>
      <div className="page-header">
        <h1>Tasks</h1>
        <Link to="/tasks/new" className="button">
          New task
        </Link>
      </div>

      <div className="filters" role="group" aria-label="Filter tasks">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setParams(f === 'all' ? {} : { status: f })}
          >
            {f}
          </button>
        ))}
      </div>

      <LoadStatus />

      {status === 'loading' ? null : visible.length === 0 ? (
        <p className="empty">No {filter === 'all' ? '' : `${filter} `}tasks.</p>
      ) : (
        <ul className="task-list">
          {visible.map((task) => (
            <TaskItem key={task.id} task={task} onToggle={toggleTask} onDelete={deleteTask} />
          ))}
        </ul>
      )}
    </section>
  )
}

export default Tasks
