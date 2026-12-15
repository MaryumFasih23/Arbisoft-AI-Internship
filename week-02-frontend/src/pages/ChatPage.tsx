import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import Avatar from '../components/Avatar'
import ErrorState from '../components/ErrorState'
import Loader from '../components/Loader'
import ActionErrorBanner from '../features/messages/components/ActionErrorBanner'
import MessageComposer from '../features/messages/components/MessageComposer'
import MessageList from '../features/messages/components/MessageList'
import { actionErrorDismissed, fetchMessages } from '../features/messages/messagesSlice'
import {
  fetchUsers,
  selectPartnerOf,
  selectUserById,
  selectUsersError,
  selectUsersStatus,
} from '../features/users/usersSlice'
import { useAppDispatch, useAppSelector } from '../store/hooks'
import './ChatPage.css'

// Shows the conversation from the point of view of the user in the URL.
function ChatPage() {
  const { userId } = useParams()
  const dispatch = useAppDispatch()
  const currentUser = useAppSelector((state) => selectUserById(state, userId))
  const partner = useAppSelector((state) => selectPartnerOf(state, userId))
  const usersStatus = useAppSelector(selectUsersStatus)
  const usersError = useAppSelector(selectUsersError)

  useEffect(() => {
    const request = dispatch(fetchMessages())
    return () => {
      request.abort()
      dispatch(actionErrorDismissed())
    }
  }, [dispatch])

  if (usersStatus === 'failed' && usersError) {
    return (
      <main className="chat chat--centered">
        <ErrorState message={usersError} onRetry={() => dispatch(fetchUsers())} />
      </main>
    )
  }
  if (usersStatus !== 'succeeded') {
    return (
      <main className="chat chat--centered">
        <Loader label="Loading conversationâ€¦" />
      </main>
    )
  }
  if (!currentUser || !partner) {
    return <Navigate to="/" replace />
  }

  return (
    <main className="chat">
      <title>{`${partner.name} · Messenger`}</title>
      <header className="chat__header">
        <Link className="chat__back" to="/" aria-label="Switch profile">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        </Link>
        <Avatar user={partner} size={40} />
        <div className="chat__title">
          <h1 className="chat__name">{partner.name}</h1>
          <p className="chat__viewer">Chatting as {currentUser.name}</p>
        </div>
      </header>

      <ActionErrorBanner />
      <MessageList currentUser={currentUser} partner={partner} />
      <MessageComposer currentUser={currentUser} partner={partner} />
    </main>
  )
}

export default ChatPage
