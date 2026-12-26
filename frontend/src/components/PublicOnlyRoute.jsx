import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function PublicOnlyRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="route-loading" aria-live="polite">
        Checking your session…
      </main>
    );
  }

  return user ? <Navigate to="/" replace /> : <Outlet />;
}
