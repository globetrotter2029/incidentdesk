import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

const navigation = [
  { to: "/", label: "Dashboard", icon: "▦", end: true },
  { to: "/incidents", label: "Incidents", icon: "◷" },
  { to: "/incidents/new", label: "Create incident", icon: "+" },
];

const pageTitles = {
  "/": "Dashboard",
  "/incidents": "Incidents",
  "/incidents/new": "Create incident",
};

export default function AppShell() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const title =
    location.pathname.startsWith("/incidents/") &&
    location.pathname !== "/incidents/new"
      ? "Incident details"
      : pageTitles[location.pathname] || "IncidentDesk";

  async function handleLogout() {
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      navigate("/login", {
        replace: true,
        state: { message: error.message, messageType: "error" },
      });
    }
  }

  return (
    <div className="app-shell">
      {menuOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className={`sidebar${menuOpen ? " sidebar-open" : ""}`}>
        <NavLink className="brand sidebar-brand" to="/" onClick={() => setMenuOpen(false)}>
          <span className="brand-mark" aria-hidden="true">I</span>
          <span>IncidentDesk</span>
        </NavLink>
        <p className="sidebar-section-label">WORKSPACE</p>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `sidebar-link${isActive ? " sidebar-link-active" : ""}`
              }
              onClick={() => setMenuOpen(false)}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-user">
          <span className="avatar" aria-hidden="true">
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="sidebar-user-copy">
            <strong>{user.name}</strong>
            <span>{user.role}</span>
          </span>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <button
            className="menu-toggle"
            type="button"
            aria-label="Open navigation"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            ☰
          </button>
          <div className="topbar-title">{title}</div>
          <div className="topbar-user">
            <span className="topbar-user-name">{user.name}</span>
            <span className="role-pill">{user.role}</span>
            <button className="text-button" type="button" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
