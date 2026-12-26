import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { ApiError, authApi, initializeCsrf } from "../api/client.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      let initializationError = null;

      try {
        await initializeCsrf();
      } catch (csrfError) {
        initializationError = csrfError;
      }

      try {
        const response = await authApi.getCurrentUser();
        if (active) {
          setUser(response.data.user);
        }
      } catch (sessionError) {
        if (!(sessionError instanceof ApiError) || sessionError.status !== 401) {
          initializationError ||= sessionError;
        }
        if (active) {
          setUser(null);
        }
      }

      if (active) {
        setError(initializationError);
        setLoading(false);
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    setError(null);
    const response = await authApi.login(credentials);
    setUser(response.data.user);
    return response.data.user;
  }, []);

  const register = useCallback(async (registration) => {
    setError(null);
    const response = await authApi.register(registration);
    return response.data.user;
  }, []);

  const logout = useCallback(async () => {
    setError(null);
    let logoutError = null;

    try {
      await authApi.logout();
    } catch (requestError) {
      if (!(requestError instanceof ApiError && requestError.status === 401)) {
        logoutError = requestError;
      }
    } finally {
      setUser(null);
    }

    try {
      await initializeCsrf();
    } catch (csrfError) {
      logoutError ||= csrfError;
    }

    if (logoutError) {
      throw logoutError;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      error,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
    }),
    [user, loading, error, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
