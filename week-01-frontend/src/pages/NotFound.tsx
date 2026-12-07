import { Link } from 'react-router'

// Fallback page for unknown routes.
function NotFound() {
  return (
    <section className="empty">
      <h1>Page not found</h1>
      <p>The page you are looking for does not exist.</p>
      <Link to="/">Back to dashboard</Link>
    </section>
  )
}

export default NotFound
