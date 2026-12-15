import './ErrorState.css'

interface ErrorStateProps {
  message: string
  onRetry: () => void
}

// Explains why loading failed and lets the user try again.
function ErrorState({ message, onRetry }: ErrorStateProps) {
  return (
    <div className="error-state" role="alert">
      <p className="error-state__message">{message}</p>
      <button type="button" className="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

export default ErrorState
