import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function HomePage() {
  const { user, logout } = useAuth();
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleLogout() {
    setError(null);
    setSubmitting(true);
    try {
      await logout();
    } catch (logoutError) {
      setError(logoutError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="workspace-page">
      <header className="workspace-header">
        <Link className="brand" to="/" aria-label="IncidentDesk">
          <span className="brand-mark" aria-hidden="true">I</span>
          <span>IncidentDesk</span>
        </Link>
        <button
          className="secondary-button"
          type="button"
          onClick={handleLogout}
          disabled={submitting}
        >
          {submitting ? "Signing out…" : "Sign out"}
        </button>
      </header>
      <section className="welcome-panel">
        <p className="eyebrow">WORKSPACE</p>
        <h1>Welcome, {user.name}</h1>
        <p>
          You’re signed in as <strong>{user.role}</strong>. Your IncidentDesk
          workspace is ready.
        </p>
        {error && <p className="inline-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
