"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getVaultState, initVault, updateVaultMeta } from "@/app/actions/vault";
import {
  createVault, decryptSecret, encryptSecret, rewrapPassword, rewrapRecovery, unlockVault,
  type AccountSecret, type VaultMeta,
} from "@/lib/crypto/vault";
import { UnlockDialog, SetupDialog, RecoveryDialog } from "./vault-dialogs";

/**
 * Tresor-Zustand im Browser. Der entschlüsselte Tresor-Schlüssel liegt NUR im Arbeitsspeicher
 * dieses Tabs (nicht extrahierbarer CryptoKey) – nie im localStorage, nie auf dem Server.
 * Neuladen der Seite oder Inaktivität sperrt den Tresor.
 */
export type VaultStatus = "loading" | "disabled" | "uninitialized" | "locked" | "unlocked" | "error";

type Ctx = {
  status: VaultStatus;
  meta: VaultMeta | null;
  autoLockMinutes: number;
  setAutoLockMinutes: (m: number) => void;
  /** Öffnet bei Bedarf den Entsperren-/Einrichten-Dialog; true sobald entsperrt */
  ensureUnlocked: () => Promise<boolean>;
  lock: () => void;
  setup: (password: string) => Promise<string>;
  unlock: (password: string) => Promise<void>;
  recover: (recoveryKey: string, newPassword: string) => Promise<void>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
  regenerateRecovery: (password: string) => Promise<string>;
  encrypt: (accountId: number, secret: AccountSecret) => Promise<string>;
  decrypt: (accountId: number, envelope: string) => Promise<AccountSecret>;
  refresh: () => Promise<void>;
};

const VaultContext = createContext<Ctx | null>(null);

export function useVault(): Ctx {
  const c = useContext(VaultContext);
  if (!c) throw new Error("useVault außerhalb von VaultProvider");
  return c;
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<VaultStatus>("loading");
  const [meta, setMeta] = useState<VaultMeta | null>(null);
  const [dialog, setDialog] = useState<null | "unlock" | "setup" | "recover">(null);
  const [autoLockMinutes, setAutoLock] = useState(15);
  const keyRef = useRef<CryptoKey | null>(null);
  const waiters = useRef<((ok: boolean) => void)[]>([]);
  const lastActivity = useRef(0);

  const resolveWaiters = (ok: boolean) => {
    waiters.current.splice(0).forEach((w) => w(ok));
  };

  const refresh = useCallback(async () => {
    const r = await getVaultState();
    if (!r.ok || !r.data) {
      setStatus("error");
      return;
    }
    if (!r.data.enabled) return setStatus("disabled");
    setMeta(r.data.meta as VaultMeta | null);
    setStatus(r.data.meta ? (keyRef.current ? "unlocked" : "locked") : "uninitialized");
  }, []);

  useEffect(() => {
    lastActivity.current = Date.now();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- einmalig nach Mount laden
    void refresh();
    const saved = Number(localStorage.getItem("fam-autolock"));
    if (saved) setAutoLock(saved);
  }, [refresh]);

  const lock = useCallback(() => {
    keyRef.current = null;
    setStatus((s) => (s === "unlocked" ? "locked" : s));
  }, []);

  // Auto-Lock bei Inaktivität
  useEffect(() => {
    const bump = () => (lastActivity.current = Date.now());
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const iv = setInterval(() => {
      if (keyRef.current && Date.now() - lastActivity.current > autoLockMinutes * 60_000) {
        lock();
        toast("Tresor wurde wegen Inaktivität gesperrt");
      }
    }, 10_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(iv);
    };
  }, [autoLockMinutes, lock]);

  const setAutoLockMinutes = (m: number) => {
    setAutoLock(m);
    localStorage.setItem("fam-autolock", String(m));
  };

  const ensureUnlocked = useCallback(async () => {
    if (keyRef.current) return true;
    let current = status;
    if (current === "loading" || current === "error") {
      // Status noch nicht geladen (Klick direkt nach Seitenaufruf): jetzt laden statt ignorieren
      const r = await getVaultState();
      if (r.ok && r.data) {
        current = !r.data.enabled ? "disabled" : r.data.meta ? "locked" : "uninitialized";
        setMeta(r.data.meta as VaultMeta | null);
        setStatus(current);
      } else current = "error";
    }
    if (current === "error") {
      toast.error("Tresor-Status konnte nicht geladen werden – ist Baserow erreichbar? Bitte erneut versuchen.");
      return false;
    }
    if (current === "disabled") {
      toast.error("Tresor ist nicht eingerichtet (siehe Einstellungen).");
      return false;
    }
    setDialog(current === "uninitialized" ? "setup" : "unlock");
    return new Promise<boolean>((res) => waiters.current.push(res));
  }, [status]);

  const unlock = async (password: string) => {
    if (!meta) throw new Error("Kein Tresor");
    keyRef.current = await unlockVault(meta, { password });
    lastActivity.current = Date.now();
    setStatus("unlocked");
  };

  const setup = async (password: string) => {
    const { meta: m, key, recoveryKey } = await createVault(password);
    const r = await initVault(m);
    if (!r.ok) throw new Error(r.error);
    keyRef.current = key;
    setMeta(m);
    setStatus("unlocked");
    return recoveryKey;
  };

  const recover = async (recoveryKey: string, newPassword: string) => {
    if (!meta) throw new Error("Kein Tresor");
    const m = await rewrapPassword(meta, { recovery: recoveryKey }, newPassword);
    const r = await updateVaultMeta(m);
    if (!r.ok) throw new Error(r.error);
    setMeta(m);
    keyRef.current = await unlockVault(m, { password: newPassword });
    setStatus("unlocked");
  };

  const changePassword = async (oldPassword: string, newPassword: string) => {
    if (!meta) throw new Error("Kein Tresor");
    const m = await rewrapPassword(meta, { password: oldPassword }, newPassword);
    const r = await updateVaultMeta(m);
    if (!r.ok) throw new Error(r.error);
    setMeta(m);
  };

  const regenerateRecovery = async (password: string) => {
    if (!meta) throw new Error("Kein Tresor");
    const { meta: m, recoveryKey } = await rewrapRecovery(meta, password);
    const r = await updateVaultMeta(m);
    if (!r.ok) throw new Error(r.error);
    setMeta(m);
    return recoveryKey;
  };

  const encrypt = async (accountId: number, secret: AccountSecret) => {
    if (!keyRef.current) throw new Error("Tresor ist gesperrt");
    lastActivity.current = Date.now();
    return encryptSecret(keyRef.current, accountId, secret);
  };
  const decrypt = async (accountId: number, envelope: string) => {
    if (!keyRef.current) throw new Error("Tresor ist gesperrt");
    return decryptSecret(keyRef.current, accountId, envelope);
  };

  const closeDialog = (unlocked: boolean) => {
    setDialog(null);
    resolveWaiters(unlocked);
  };

  return (
    <VaultContext.Provider
      value={{
        status, meta, autoLockMinutes, setAutoLockMinutes, ensureUnlocked, lock, setup, unlock, recover,
        changePassword, regenerateRecovery, encrypt, decrypt, refresh,
      }}
    >
      {children}
      {dialog === "unlock" ? (
        <UnlockDialog onClose={closeDialog} onRecover={() => setDialog("recover")} />
      ) : null}
      {dialog === "setup" ? <SetupDialog onClose={closeDialog} /> : null}
      {dialog === "recover" ? <RecoveryDialog onClose={closeDialog} /> : null}
    </VaultContext.Provider>
  );
}
