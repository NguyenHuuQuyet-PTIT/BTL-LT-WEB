import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api } from "./lib/api";
import { clearAssistantSession } from "./lib/assistant-session";
import { portalForPath } from "./lib/portal";
import { AUTH_SIGNAL_KEY, consumeGoogleLogin, publishAuthChange } from "./lib/authSignals";
import { activateCartScope, currentGuestCart, flushCart, refreshCartScope, removeGuestCart, store, suspendCartScope } from "./store";

const AuthContext = createContext(null);

async function readSession(portal) {
  try {
    return (await api("/auth/session", { portal })).user;
  } catch (error) {
    if (error.status && error.status < 500) throw error;
    return (await api("/auth/session", { portal })).user;
  }
}

export function AuthProvider({ children }) {
  const [sessions, setSessions] = useState({
    customer: { user: null, loading: true, loaded: false },
    management: { user: null, loading: true, loaded: false },
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const sessionVersion = useRef(0);
  const lastFocusCheck = useRef(0);
  const pathname = useLocation().pathname;
  const portal = portalForPath(pathname);
  const googleConfirmationPending = /^\/google\/(?:pending|verify)$/.test(pathname);
  const { user, loading } = sessions[portal];

  useEffect(() => {
    if (sessions[portal].loaded) return undefined;
    let active = true;
    const version = ++sessionVersion.current;
    async function loadSession() {
      let account = null;
      try { account = await readSession(portal); } catch { /* An unavailable session check acts as signed out. */ }
      if (!active || version !== sessionVersion.current) return;
      // Keep the guest-cart marker while Google email confirmation is still pending.
      const googleLogin = portal === "customer" && account && !googleConfirmationPending ? consumeGoogleLogin(account.id) : null;
      if (portal === "customer") {
        try {
          await activateCartScope(account?.id, { transferGuest: Boolean(account && googleLogin === "guest"), preserveGuest: googleConfirmationPending });
        } catch (error) {
          if (error.status !== 409) throw error;
          account = await readSession(portal);
          await activateCartScope(account?.id, { preserveGuest: googleConfirmationPending });
        }
      }
      if (!active || version !== sessionVersion.current) return;
      if (googleLogin && account) publishAuthChange();
      setSessions((current) => ({ ...current, [portal]: { user: account, loading: false, loaded: true } }));
    }
    loadSession().catch(() => {
      if (active && version === sessionVersion.current) {
        if (portal === "customer") activateCartScope(null);
        setSessions((current) => ({ ...current, [portal]: { user: null, loading: false, loaded: true } }));
      }
    });
    return () => { active = false; };
  }, [portal, sessions[portal].loaded, refreshVersion]);

  useEffect(() => {
    if (portal !== "customer") return undefined;
    let checking = false;
    let active = true;

    function refreshSession() {
      sessionVersion.current += 1;
      suspendCartScope();
      setSessions((current) => ({ ...current, customer: { user: null, loading: true, loaded: false } }));
      setRefreshVersion((current) => current + 1);
    }
    function onStorage(event) {
      if (event.key === AUTH_SIGNAL_KEY) {
        removeGuestCart();
        refreshSession();
      }
    }
    async function onVisible() {
      const { ready, scope } = store.getState().cart;
      const now = Date.now();
      if (document.visibilityState !== "visible" || !ready || checking || now - lastFocusCheck.current < 500) return;
      lastFocusCheck.current = now;
      const version = sessionVersion.current;
      checking = true;
      try {
        // Keep the checkout mounted while validating the same account in the background.
        const account = await readSession(portal);
        if (!active || version !== sessionVersion.current || store.getState().cart.scope !== scope) return;
        if ((account?.id ?? "guest") !== scope) refreshSession();
        else if (account) {
          setSessions((current) => current.customer.user === user && user?.id === account.id
            ? { ...current, customer: { ...current.customer, user: account } }
            : current);
          refreshCartScope(account.id);
        }
      } catch {
        // The next focus can retry. Account-scoped requests still validate the session on the server.
      } finally {
        checking = false;
      }
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [portal, user]);

  const value = useMemo(() => {
    async function acceptAccount(account) {
      const version = ++sessionVersion.current;
      if (portal === "customer") {
        const fromGuest = store.getState().cart.scope === "guest";
        const guest = fromGuest ? currentGuestCart() : null;
        suspendCartScope();
        setSessions((current) => ({ ...current, customer: { user: null, loading: true, loaded: true } }));
        publishAuthChange();
        try { await activateCartScope(account.id, { transferGuest: fromGuest, guest }); }
        catch (error) {
          if (version === sessionVersion.current) {
            setSessions((current) => ({ ...current, customer: { user: null, loading: true, loaded: false } }));
            setRefreshVersion((current) => current + 1);
          }
          throw error;
        }
        if (version !== sessionVersion.current) throw new Error("Tài khoản đã thay đổi. Vui lòng thử lại.");
      }
      setSessions((current) => ({ ...current, [portal]: { user: account, loading: false, loaded: true } }));
      return account;
    }

    return {
      user,
      loading,
      async login(values) {
        if (portal === "customer" && user?.id) await flushCart(user.id).catch(() => {});
        const data = await api("/auth/login", { method: "POST", portal, body: { ...values, portal } });
        return acceptAccount(data.user);
      },
      async register(values) {
        if (portal === "customer" && user?.id) await flushCart(user.id).catch(() => {});
        const data = await api("/auth/register", { method: "POST", portal, body: values });
        return acceptAccount(data.user);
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
        if (portal === "customer" && user?.id) await flushCart(user.id).catch(() => {});
        await api("/auth/logout", { method: "POST", portal, headers: user?.id ? { "X-Auth-User": user.id } : {} });
        clearAssistantSession(portal);
        const version = ++sessionVersion.current;
        if (portal === "customer") {
          suspendCartScope();
          setSessions((current) => ({ ...current, customer: { user: null, loading: true, loaded: true } }));
          publishAuthChange();
          await activateCartScope(null);
        }
        if (version === sessionVersion.current)
          setSessions((current) => ({ ...current, [portal]: { user: null, loading: false, loaded: true } }));
      },
    };
  }, [user, loading, portal]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
