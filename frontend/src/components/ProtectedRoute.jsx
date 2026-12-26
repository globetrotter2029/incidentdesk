import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function ProtectedRoute({ allowedRoles }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="route-loading" aria-live="polite">
        Checking your session…
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <main className="route-message">
        <h1>Access unavailable</h1>
        <p>Your account does not have permission to view this page.</p>
      </main>
    );
  }

  return <Outlet />;
}
