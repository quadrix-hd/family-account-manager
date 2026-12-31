"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getVaultState, initVault, updateVaultMeta } from "@/app/actions/vault";
import {
  createVault, decryptSecret, encryptSecret, rewrapPassword, rewrapRecovery, unlockVault,
  type AccountSecret, type VaultMeta,
} from "@/lib/crypto/vault";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/dictionary";
import { UnlockDialog, SetupDialog, RecoveryDialog } from "./vault-dialogs";

/** Error codes thrown by src/lib/crypto → i18n key, so the UI can show them translated. */
const CRYPTO_ERRORS: Record<string, keyof Messages["vault"]["cryptoErrors"]> = {
  ERR_WRONG_PASSWORD: "wrongPassword",
  ERR_WRONG_RECOVERY_KEY: "wrongRecoveryKey",
  ERR_INCOMPLETE_RECOVERY_KEY: "incompleteRecoveryKey",
  ERR_INVALID_BASE32: "invalidBase32",
  ERR_UNKNOWN_FORMAT: "unknownFormat",
};

function localizeError(t: Messages, e: unknown): unknown {
  const key = e instanceof Error ? CRYPTO_ERRORS[e.message] : undefined;
  return key ? new Error(t.vault.cryptoErrors[key]) : e;
}

/**
 * Vault state in the browser. The decrypted vault key lives ONLY in the memory of this tab
 * (non-extractable CryptoKey) – never in localStorage, never on the server.
 * Reloading the page or inactivity locks the vault.
 */
export type VaultStatus = "loading" | "disabled" | "uninitialized" | "locked" | "unlocked" | "error";

type Ctx = {
  status: VaultStatus;
  meta: VaultMeta | null;
  autoLockMinutes: number;
  setAutoLockMinutes: (m: number) => void;
  /** Opens the unlock/setup dialog if needed; resolves true once unlocked */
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
  if (!c) throw new Error("useVault used outside of VaultProvider");
  return c;
}

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const t = useT();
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
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load once after mount
    void refresh();
    const saved = Number(localStorage.getItem("fam-autolock"));
    if (saved) setAutoLock(saved);
  }, [refresh]);

  const lock = useCallback(() => {
    keyRef.current = null;
    setStatus((s) => (s === "unlocked" ? "locked" : s));
  }, []);

  // Auto-lock on inactivity
  useEffect(() => {
    const bump = () => (lastActivity.current = Date.now());
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const iv = setInterval(() => {
      if (keyRef.current && Date.now() - lastActivity.current > autoLockMinutes * 60_000) {
        lock();
        toast(t.vault.autoLocked);
      }
    }, 10_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(iv);
    };
  }, [autoLockMinutes, lock, t]);

  const setAutoLockMinutes = (m: number) => {
    setAutoLock(m);
    localStorage.setItem("fam-autolock", String(m));
  };

  const ensureUnlocked = useCallback(async () => {
    if (keyRef.current) return true;
    let current = status;
    if (current === "loading" || current === "error") {
      // Status not loaded yet (click right after page load): load it now instead of ignoring the click
      const r = await getVaultState();
      if (r.ok && r.data) {
        current = !r.data.enabled ? "disabled" : r.data.meta ? "locked" : "uninitialized";
        setMeta(r.data.meta as VaultMeta | null);
        setStatus(current);
      } else current = "error";
    }
    if (current === "error") {
      toast.error(t.vault.stateLoadFailed);
      return false;
    }
    if (current === "disabled") {
      toast.error(t.vault.notSetUp);
      return false;
    }
    setDialog(current === "uninitialized" ? "setup" : "unlock");
    return new Promise<boolean>((res) => waiters.current.push(res));
  }, [status, t]);

  const rethrow = (e: unknown): never => {
    throw localizeError(t, e);
  };

  const unlock = async (password: string) => {
    if (!meta) throw new Error(t.vault.noVault);
    keyRef.current = await unlockVault(meta, { password }).catch(rethrow);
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
    if (!meta) throw new Error(t.vault.noVault);
    const m = await rewrapPassword(meta, { recovery: recoveryKey }, newPassword).catch(rethrow);
    const r = await updateVaultMeta(m);
    if (!r.ok) throw new Error(r.error);
    setMeta(m);
    keyRef.current = await unlockVault(m, { password: newPassword });
    setStatus("unlocked");
  };

  const changePassword = async (oldPassword: string, newPassword: string) => {
    if (!meta) throw new Error(t.vault.noVault);
    const m = await rewrapPassword(meta, { password: oldPassword }, newPassword).catch(rethrow);
    const r = await updateVaultMeta(m);
    if (!r.ok) throw new Error(r.error);
    setMeta(m);
  };

  const regenerateRecovery = async (password: string) => {
    if (!meta) throw new Error(t.vault.noVault);
    const { meta: m, recoveryKey } = await rewrapRecovery(meta, password).catch(rethrow);
    const r = await updateVaultMeta(m);
    if (!r.ok) throw new Error(r.error);
    setMeta(m);
    return recoveryKey;
  };

  const encrypt = async (accountId: number, secret: AccountSecret) => {
    if (!keyRef.current) throw new Error(t.vault.locked);
    lastActivity.current = Date.now();
    return encryptSecret(keyRef.current, accountId, secret);
  };
  const decrypt = async (accountId: number, envelope: string) => {
    if (!keyRef.current) throw new Error(t.vault.locked);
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
