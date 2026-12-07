import { Link } from 'react-router'
import LoadStatus from '../components/LoadStatus'
import { useTasks } from '../context/tasks'

// Shows task totals derived from the shared list.
function Dashboard() {
  const { tasks } = useTasks()
  const completed = tasks.filter((task) => task.completed).length

  const stats = [
    { label: 'Total', value: tasks.length, to: '/tasks' },
    { label: 'Pending', value: tasks.length - completed, to: '/tasks?status=pending' },
    { label: 'Completed', value: completed, to: '/tasks?status=completed' },
  ]

  return (
    <section>
      <div className="page-header">
        <h1>Dashboard</h1>
        <Link to="/tasks/new" className="button">
          New task
        </Link>
      </div>
      <LoadStatus />
      <dl className="stats">
        {stats.map((stat) => (
          <div key={stat.label} className="stat">
            <dt>
              <Link to={stat.to}>{stat.label}</Link>
            </dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export default Dashboard
