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
    </>
  )
}

export default Layout
