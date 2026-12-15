import { Link } from 'react-router'
import { isDemoMode } from '../api'
import Avatar from '../components/Avatar'
import ErrorState from '../components/ErrorState'
import Loader from '../components/Loader'
import {
  fetchUsers,
  selectUsers,
  selectUsersError,
  selectUsersStatus,
} from '../features/users/usersSlice'
import { useAppDispatch, useAppSelector } from '../store/hooks'
import './ProfilePage.css'

// Lets the visitor choose which profile to chat as.
function ProfilePage() {
  const dispatch = useAppDispatch()
  const users = useAppSelector(selectUsers)
  const status = useAppSelector(selectUsersStatus)
  const error = useAppSelector(selectUsersError)

  return (
    <main className="profiles">
      <title>Messenger</title>
      <p className="profiles__brand">Messenger</p>
      <h1 className="profiles__title">Who’s chatting?</h1>
      <p className="profiles__subtitle">Choose a profile to open the conversation.</p>

      {status === 'failed' && error ? (
        <ErrorState message={error} onRetry={() => dispatch(fetchUsers())} />
      ) : status !== 'succeeded' ? (
        <Loader label="Loading profiles…" />
      ) : (
        <ul className="profiles__list">
          {users.map((user) => (
            <li key={user.id}>
              <Link className="profile" to={`/chat/${user.id}`}>
                <Avatar user={user} size={104} />
                <span className="profile__name">{user.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {isDemoMode && (
        <p className="profiles__demo">Demo mode: messages are saved in this browser only.</p>
      )}
    </main>
  )
}

export default ProfilePage
