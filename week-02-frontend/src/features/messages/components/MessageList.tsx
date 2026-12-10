import ErrorState from '../../../components/ErrorState'
import Loader from '../../../components/Loader'
import { useAppDispatch, useAppSelector } from '../../../store/hooks'
import type { User } from '../../../types'
import {
  fetchMessages,
  selectConversation,
  selectMessagesError,
  selectMessagesStatus,
} from '../messagesSlice'
import MessageBubble from './MessageBubble'
import './MessageList.css'

interface MessageListProps {
  currentUser: User
  partner: User
}

// Shows the conversation, or a loading, error or empty state.
function MessageList({ currentUser, partner }: MessageListProps) {
  const dispatch = useAppDispatch()
  const status = useAppSelector(selectMessagesStatus)
  const error = useAppSelector(selectMessagesError)
  const messages = useAppSelector((state) => selectConversation(state, currentUser.id, partner.id))

  if (status === 'failed' && error) {
    return <ErrorState message={error} onRetry={() => dispatch(fetchMessages())} />
  }
  if (status !== 'succeeded') {
    return <Loader label="Loading messages…" />
  }
  if (messages.length === 0) {
    return (
      <div className="message-list__empty">
        <p className="message-list__empty-title">No messages yet</p>
        <p>Say hello to {partner.name} to start the conversation.</p>
      </div>
    )
  }

  return (
    <ol className="message-list" aria-label={`Conversation with ${partner.name}`}>
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
    </ol>
  )
}

export default MessageList
