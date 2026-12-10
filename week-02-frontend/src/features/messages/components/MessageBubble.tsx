import type { Message } from '../../../types'
import { formatTime } from '../../../utils/formatDate'
import './MessageBubble.css'

interface MessageBubbleProps {
  message: Message
}

// Renders one message with its time and edited label.
function MessageBubble({ message }: MessageBubbleProps) {
  return (
    <li className="message">
      <div className="message__bubble">{message.content}</div>
      <p className="message__meta">
        <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
        {message.updatedAt && <span> · Edited</span>}
      </p>
    </li>
  )
}

export default MessageBubble
