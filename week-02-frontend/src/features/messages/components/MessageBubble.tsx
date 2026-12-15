import { useState } from 'react'
import { useAppDispatch } from '../../../store/hooks'
import type { Message } from '../../../types'
import { formatTime } from '../../../utils/formatDate'
import { deleteMessage } from '../messagesSlice'
import MessageEditor from './MessageEditor'
import './MessageBubble.css'

interface MessageBubbleProps {
  message: Message
  isOwn: boolean
  isGrouped: boolean
  senderName: string
}

type Mode = 'view' | 'edit' | 'confirm-delete'

// Renders one message, aligned right when the current user sent it, with edit and delete for own messages.
function MessageBubble({ message, isOwn, isGrouped, senderName }: MessageBubbleProps) {
  const dispatch = useAppDispatch()
  const [mode, setMode] = useState<Mode>('view')
  const [isDeleting, setIsDeleting] = useState(false)

  // Deletes the message; on failure the bubble returns to its normal view.
  async function confirmDelete() {
    setIsDeleting(true)
    const result = await dispatch(deleteMessage(message.id))
    if (deleteMessage.rejected.match(result)) {
      setIsDeleting(false)
      setMode('view')
    }
  }

  const className = ['message', isOwn && 'message--own', isGrouped && 'message--grouped']
    .filter(Boolean)
    .join(' ')

  if (mode === 'edit') {
    return (
      <li className={className}>
        <MessageEditor message={message} onClose={() => setMode('view')} />
      </li>
    )
  }

  return (
    <li className={className}>
      <div className="message__row">
        {isOwn && mode === 'view' && (
          <div className="message__actions">
            <button
              type="button"
              className="message__action"
              aria-label="Edit message"
              onClick={() => setMode('edit')}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path
                  d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              className="message__action"
              aria-label="Delete message"
              onClick={() => setMode('confirm-delete')}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path
                  d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        )}
        <div className="message__bubble">
          <span className="visually-hidden">{isOwn ? 'You' : senderName}: </span>
          {message.content}
        </div>
      </div>

      {mode === 'confirm-delete' ? (
        <div className="message__confirm" role="group" aria-label="Confirm delete">
          <span>Delete this message?</span>
          <button
            type="button"
            className="button button--ghost"
            disabled={isDeleting}
            onClick={() => setMode('view')}
          >
            Cancel
          </button>
          <button
            type="button"
            className="button button--danger"
            disabled={isDeleting}
            onClick={confirmDelete}
          >
            {isDeleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      ) : (
        <p className="message__meta">
          <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
          {message.updatedAt && <span> · Edited</span>}
        </p>
      )}
    </li>
  )
}

export default MessageBubble
