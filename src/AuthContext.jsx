import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./lib/api";
import { portalForPath } from "./lib/portal";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [sessions, setSessions] = useState({
    customer: { user: null, loading: true, loaded: false },
    management: { user: null, loading: true, loaded: false },
  });
  const portal = portalForPath(useLocation().pathname);
  const { user, loading } = sessions[portal];
  useEffect(() => {
    if (sessions[portal].loaded) return;
    let active = true;
    api("/auth/session", { portal })
      .then((data) => {
        if (active) setSessions((current) => current[portal].loaded ? current : ({ ...current, [portal]: { user: data.user, loading: false, loaded: true } }));
      })
      .catch(() => {
        if (active) setSessions((current) => current[portal].loaded ? current : ({ ...current, [portal]: { user: null, loading: false, loaded: true } }));
      });
    return () => {
      active = false;
    };
  }, [portal, sessions[portal].loaded]);
  const value = useMemo(
    () => ({
      user,
      loading,
      async login(values) {
        const data = await api("/auth/login", { method: "POST", portal, body: { ...values, portal } });
        setSessions((current) => ({ ...current, [portal]: { user: data.user, loading: false, loaded: true } }));
        return data.user;
      },
      async register(values) {
        const data = await api("/auth/register", {
          method: "POST",
          portal,
          body: values,
        });
        setSessions((current) => ({ ...current, [portal]: { user: data.user, loading: false, loaded: true } }));
        return data.user;
      },
      async updateProfile(values) {
        const data = await api("/auth/me", { method: "PATCH", portal, body: values });
        setSessions((current) => ({ ...current, [portal]: { user: data.user, loading: false, loaded: true } }));
      },
      async verify(channel, code) {
        const data = await api("/auth/verification/check", { method: "POST", portal, body: { channel, code } });
        setSessions((current) => ({ ...current, [portal]: { user: data.user, loading: false, loaded: true } }));
        return data.user;
      },
      async logout() {
        await api("/auth/logout", { method: "POST", portal });
        setSessions((current) => ({ ...current, [portal]: { user: null, loading: false, loaded: true } }));
      },
    }),
    [user, loading, portal],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
