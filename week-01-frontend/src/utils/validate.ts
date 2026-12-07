import { priorities, type TaskInput } from '../types'

const TITLE_MIN = 3
const TITLE_MAX = 100
const DESCRIPTION_MAX = 500

export type TaskErrors = Partial<Record<keyof TaskInput, string>>

// Returns today's local date as YYYY-MM-DD.
function today() {
  return new Date().toLocaleDateString('en-CA')
}

// Checks task input and returns an error message for each invalid field.
export function validateTask(input: TaskInput): TaskErrors {
  const errors: TaskErrors = {}

  if (!input.title) {
    errors.title = 'Title is required.'
  } else if (input.title.length < TITLE_MIN) {
    errors.title = `Title must be at least ${TITLE_MIN} characters.`
  } else if (input.title.length > TITLE_MAX) {
    errors.title = `Title must be ${TITLE_MAX} characters or fewer.`
  }

  if (input.description.length > DESCRIPTION_MAX) {
    errors.description = `Description must be ${DESCRIPTION_MAX} characters or fewer.`
  }

  if (!priorities.includes(input.priority)) {
    errors.priority = 'Choose a valid priority.'
  }

  if (input.dueDate && input.dueDate < today()) {
    errors.dueDate = 'Due date cannot be in the past.'
  }

  return errors
}
