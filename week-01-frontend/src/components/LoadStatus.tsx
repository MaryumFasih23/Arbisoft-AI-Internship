import { useTasks } from '../context/tasks'

// Shows the loading or error state of the initial task request.
function LoadStatus() {
  const { status, error, retry } = useTasks()

  if (status === 'loading') {
    return (
      <p className="notice" role="status">
        Loading tasks...
      </p>
    )
  }

  if (status === 'error') {
    return (
      <div className="notice failed" role="alert">
        <p>Could not load tasks. {error}</p>
        <button type="button" className="button subtle" onClick={retry}>
          Try again
        </button>
      </div>
    )
  }

  return null
}

export default LoadStatus
