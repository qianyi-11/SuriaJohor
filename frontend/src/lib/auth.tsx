"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { api, tokenStore, type User } from "./api";

type DemoRole = "installer" | "gov";
const Ctx = createContext<{
  user: User | null; ready: boolean; login: (e: string, p: string) => Promise<User>;
  demoLogin: (role: DemoRole) => Promise<User>; logout: () => void;
}>({
  user: null, ready: false, login: async () => { throw new Error("no provider"); },
  demoLogin: async () => { throw new Error("no provider"); }, logout: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Restoring a saved session from localStorage can only happen after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!tokenStore.get()) { setReady(true); return; }
    api.me().then(setUser).catch(() => tokenStore.clear()).finally(() => setReady(true));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    tokenStore.set(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const demoLogin = useCallback(async (role: DemoRole) => {
    const res = await api.demoLogin(role);
    tokenStore.set(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => { tokenStore.clear(); setUser(null); }, []);

  return <Ctx.Provider value={{ user, ready, login, demoLogin, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
