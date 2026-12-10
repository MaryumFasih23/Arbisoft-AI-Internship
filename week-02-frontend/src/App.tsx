import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { fetchUsers } from './features/users/usersSlice'
import ChatPage from './pages/ChatPage'
import ProfilePage from './pages/ProfilePage'
import { useAppDispatch } from './store/hooks'

// Loads the profiles once and maps each URL to its page.
function App() {
  const dispatch = useAppDispatch()

  useEffect(() => {
    const request = dispatch(fetchUsers())
    return () => request.abort()
  }, [dispatch])

  return (
    <Routes>
      <Route path="/" element={<ProfilePage />} />
      <Route path="/chat/:userId" element={<ChatPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default App
