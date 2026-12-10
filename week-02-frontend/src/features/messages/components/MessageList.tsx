import { useEffect, useRef } from 'react'
import ErrorState from '../../../components/ErrorState'
import Loader from '../../../components/Loader'
import { useAppDispatch, useAppSelector } from '../../../store/hooks'
import type { Message, User } from '../../../types'
import { formatDay } from '../../../utils/formatDate'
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

// Shows the conversation, or a loading, error or empty state, and keeps the newest message in view.
function MessageList({ currentUser, partner }: MessageListProps) {
  const dispatch = useAppDispatch()
  const status = useAppSelector(selectMessagesStatus)
  const error = useAppSelector(selectMessagesError)
  const messages = useAppSelector((state) => selectConversation(state, currentUser.id, partner.id))
  const scrollRef = useRef<HTMLDivElement>(null)
  const previousCount = useRef(0)

  useEffect(() => {
    const container = scrollRef.current
    if (container && messages.length > previousCount.current) {
      const isFirstLoad = previousCount.current === 0
      container.scrollTo({ top: container.scrollHeight, behavior: isFirstLoad ? 'auto' : 'smooth' })
    }
    previousCount.current = messages.length
  }, [messages.length])

  return (
    <div className="message-list" ref={scrollRef}>
      {status === 'failed' && error ? (
        <ErrorState message={error} onRetry={() => dispatch(fetchMessages())} />
      ) : status !== 'succeeded' ? (
        <Loader label="Loading messages…" />
      ) : messages.length === 0 ? (
        <div className="message-list__empty">
          <p className="message-list__empty-title">No messages yet</p>
          <p>Say hello to {partner.name} to start the conversation.</p>
        </div>
      ) : (
        <ol className="message-list__items" aria-label={`Conversation with ${partner.name}`}>
          {messages.map((message, index) => (
            <MessageRow
              key={message.id}
              message={message}
              previous={messages[index - 1]}
              isOwn={message.senderId === currentUser.id}
              senderName={partner.name}
            />
          ))}
        </ol>
      )}
    </div>
  )
}

interface MessageRowProps {
  message: Message
  previous: Message | undefined
  isOwn: boolean
  senderName: string
}

// Adds a day divider before each new day and groups back-to-back messages from one sender.
function MessageRow({ message, previous, isOwn, senderName }: MessageRowProps) {
  const day = formatDay(message.createdAt)
  const showDay = !previous || formatDay(previous.createdAt) !== day
  const isGrouped = !showDay && previous?.senderId === message.senderId

  return (
    <>
      {showDay && (
        <li className="message-list__day" aria-hidden="true">
          {day}
        </li>
      )}
      <MessageBubble
        message={message}
        isOwn={isOwn}
        isGrouped={isGrouped}
        senderName={senderName}
      />
    </>
  )
}

export default MessageList
