import { useNavigate } from 'react-router'
import TaskForm from '../components/TaskForm'
import { useTasks } from '../context/tasks'
import type { TaskInput } from '../types'

// Page for creating a new task.
function NewTask() {
  const { addTask } = useTasks()
  const navigate = useNavigate()

  // Saves the task and returns to the list.
  function handleSubmit(input: TaskInput) {
    addTask(input)
    navigate('/tasks')
  }

  return (
    <section>
      <h1>New task</h1>
      <TaskForm onSubmit={handleSubmit} />
    </section>
  )
}

export default NewTask
