/** App config (/api/config) and the logged-in user (/api/auth/me). */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, type AppConfig } from "./api";
import type { User } from "./api-types";

type SessionCtx = {
  config: AppConfig | null;
  user: User | null;
  /** true until config and user are known */
  loading: boolean;
  reload: () => Promise<void>;
  setUser: (u: User | null) => void;
};

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      const c = await api.config();
      setConfig(c);
      if (!c.setupRequired) {
        try {
          setUser((await api.me()).user);
        } catch {
          setUser(null);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return <Ctx.Provider value={{ config, user, loading, reload, setUser }}>{children}</Ctx.Provider>;
}

export function useSession(): SessionCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSession must be used inside <SessionProvider>");
  return c;
}
