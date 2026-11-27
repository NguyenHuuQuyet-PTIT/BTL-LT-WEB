import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    api("/auth/me")
      .then((data) => {
        if (active) setUser(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const value = useMemo(
    () => ({
      user,
      loading,
      async login(values) {
        const data = await api("/auth/login", { method: "POST", body: values });
        setUser(data.user);
        return data.user;
      },
      async register(values) {
        const data = await api("/auth/register", {
          method: "POST",
          body: values,
        });
        setUser(data.user);
        return data.user;
      },
      async updateProfile(values) {
        const data = await api("/auth/me", { method: "PATCH", body: values });
        setUser(data.user);
      },
      async logout() {
        await api("/auth/logout", { method: "POST" });
        setUser(null);
      },
    }),
    [user, loading],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
