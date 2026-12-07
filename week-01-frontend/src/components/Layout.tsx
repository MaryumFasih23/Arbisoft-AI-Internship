import { Link, NavLink, Outlet } from 'react-router'

// Shared page frame with the main navigation.
function Layout() {
  return (
    <>
      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            TaskFlow
          </Link>
          <nav aria-label="Main">
            <NavLink to="/" end>
              Dashboard
            </NavLink>
            <NavLink to="/tasks" end>
              Tasks
            </NavLink>
            <NavLink to="/tasks/new">New task</NavLink>
          </nav>
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
      <footer className="container footer">
        Sample tasks come from the JSONPlaceholder mock API. Changes are kept in memory and reset
        when the page reloads.
      </footer>
    </>
  )
}

export default Layout
