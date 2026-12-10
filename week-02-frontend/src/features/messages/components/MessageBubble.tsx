import type { Message } from '../../../types'
import { formatTime } from '../../../utils/formatDate'
import './MessageBubble.css'

interface MessageBubbleProps {
  message: Message
  isOwn: boolean
  senderName: string
}

// Renders one message, aligned right when the current user sent it.
function MessageBubble({ message, isOwn, senderName }: MessageBubbleProps) {
  return (
    <li className={isOwn ? 'message message--own' : 'message'}>
      <div className="message__bubble">
        <span className="visually-hidden">{isOwn ? 'You' : senderName}: </span>
        {message.content}
      </div>
      <p className="message__meta">
        <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
        {message.updatedAt && <span> · Edited</span>}
      </p>
    </li>
  )
}

export default MessageBubble
