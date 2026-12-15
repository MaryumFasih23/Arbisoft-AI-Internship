import { useAppDispatch, useAppSelector } from '../../../store/hooks'
import { actionErrorDismissed, selectActionError } from '../messagesSlice'
import './ActionErrorBanner.css'

// Reports a failed send, edit or delete until the user dismisses it or the next action succeeds.
function ActionErrorBanner() {
  const dispatch = useAppDispatch()
  const error = useAppSelector(selectActionError)

  if (!error) return null

  return (
    <div className="action-error" role="alert">
      <p className="action-error__text">{error}</p>
      <button
        type="button"
        className="action-error__close"
        aria-label="Dismiss error"
        onClick={() => dispatch(actionErrorDismissed())}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </button>
    </div>
  )
}

export default ActionErrorBanner
