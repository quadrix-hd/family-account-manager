"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Lock, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { generatePassword, type AccountSecret } from "@/lib/crypto/vault";
import { isValidTotp } from "@/lib/crypto/totp";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Tooltip } from "@/components/ui/misc";
import { StrengthBar } from "./vault-dialogs";
import { TotpCode } from "./totp-code";
import { useVault } from "./vault-provider";

export type SecretEditorState = {
  ready: boolean;
  dirty: boolean;
  values: AccountSecret;
};

/**
 * Verwaltet Passwort / 2FA / geheime Notiz eines Accounts im Formular.
 * Die Eingabefelder haben bewusst KEIN name-Attribut → sie landen nie im FormData an den Server.
 */
export function useSecretEditor(accountId: number | null, envelope: string | null) {
  const vault = useVault();
  const [state, setState] = useState<SecretEditorState>({ ready: false, dirty: false, values: {} });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (vault.status !== "unlocked") return;
    if (!envelope || !accountId) return setState((s) => ({ ...s, ready: true }));
    try {
      const values = await vault.decrypt(accountId, envelope);
      setState({ ready: true, dirty: false, values });
    } catch {
      // Nicht hängen bleiben: Fehler zeigen und Neueingabe (Überschreiben) erlauben
      setError("Die vorhandenen Zugangsdaten konnten nicht entschlüsselt werden (anderer Tresor oder beschädigt). Neu eingegebene Daten ersetzen sie beim Speichern.");
      setState({ ready: true, dirty: false, values: {} });
    }
  }, [vault, accountId, envelope]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- nach Entsperren entschlüsseln
    if (vault.status === "unlocked" && !state.ready) void load();
    if (vault.status === "locked" && state.ready && !state.dirty) setState({ ready: false, dirty: false, values: {} });
  }, [vault.status, state.ready, state.dirty, load]);

  const set = (patch: Partial<AccountSecret>) =>
    setState((s) => ({
      ...s,
      dirty: true,
      values: { ...s.values, ...patch, ...(patch.password !== undefined && patch.password !== s.values.password ? { pwChangedAt: new Date().toISOString() } : {}) },
    }));

  return { state, set, error, unlock: vault.ensureUnlocked, vaultStatus: vault.status };
}

export function SecretEditor({ editor, hadSecret }: { editor: ReturnType<typeof useSecretEditor>; hadSecret: boolean }) {
  const { state, set, error, unlock, vaultStatus } = editor;
  const [show, setShow] = useState(false);
  const v = state.values;

  if (vaultStatus === "disabled") {
    return (
      <p className="rounded-lg border border-dashed p-3 text-[13px] text-muted-foreground sm:col-span-2">
        Der Tresor ist noch nicht eingerichtet (Tabelle „System“ fehlt). Siehe Einstellungen.
      </p>
    );
  }
  if (!state.ready) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-muted/30 p-4 sm:col-span-2 sm:flex-row sm:items-center">
        <Lock className="size-5 text-muted-foreground" />
        <p className="flex-1 text-[13px] text-muted-foreground">
          {hadSecret ? "Für diesen Account sind verschlüsselte Zugangsdaten hinterlegt." : "Passwort, 2FA-Code und geheime Notiz werden Ende-zu-Ende verschlüsselt."}{" "}
          Zum Bearbeiten den Tresor entsperren.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void unlock()}>
          <Lock />{vaultStatus === "uninitialized" ? "Tresor einrichten" : "Entsperren"}
        </Button>
      </div>
    );
  }
  return (
    <>
      {error ? <p className="text-sm text-destructive sm:col-span-2">{error}</p> : null}
      <Field label="Passwort" htmlFor="sec-pw" className="sm:col-span-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input
              id="sec-pw"
              type={show ? "text" : "password"}
              value={v.password ?? ""}
              onChange={(e) => set({ password: e.target.value })}
              autoComplete="new-password"
              spellCheck={false}
              className="pr-9 font-mono"
              aria-label="Passwort"
              data-1p-ignore
              data-lpignore="true"
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={show ? "Verbergen" : "Anzeigen"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <Tooltip content="Sicheres Passwort generieren">
            <Button type="button" variant="outline" size="icon" onClick={() => { set({ password: generatePassword(20) }); setShow(true); }} aria-label="Passwort generieren">
              <RefreshCw />
            </Button>
          </Tooltip>
        </div>
      </Field>
      {v.password ? <div className="sm:col-span-2"><StrengthBar pw={v.password} /></div> : null}
      <Field
        label="2FA-Secret (TOTP)"
        htmlFor="sec-totp"
        className="sm:col-span-2"
        error={v.totp && !isValidTotp(v.totp) ? ["Kein gültiges Base32-Secret / otpauth://-Link"] : undefined}
        hint="Base32-Schlüssel oder otpauth://-Link aus der 2FA-Einrichtung (statt QR-Code „Schlüssel manuell eingeben“)"
      >
        <Input id="sec-totp" value={v.totp ?? ""} onChange={(e) => set({ totp: e.target.value.trim() })} spellCheck={false} autoComplete="off" className="font-mono" aria-label="2FA-Secret" />
      </Field>
      {v.totp && isValidTotp(v.totp) ? (
        <div className="flex items-center gap-2 text-sm sm:col-span-2"><span className="text-muted-foreground">Aktueller Code:</span><TotpCode secret={v.totp} /></div>
      ) : null}
      <Field label="Geheime Notiz" htmlFor="sec-note" className="sm:col-span-2" hint="Sicherheitsfragen, Backup-Codes, PIN … – verschlüsselt">
        <Textarea id="sec-note" value={v.note ?? ""} onChange={(e) => set({ note: e.target.value })} rows={3} aria-label="Geheime Notiz" />
      </Field>
      <div className="flex items-center gap-2 text-xs text-success sm:col-span-2">
        <ShieldCheck className="size-3.5" />Wird vor dem Speichern in deinem Browser verschlüsselt.
        {v.password || v.totp || v.note ? (
          <button type="button" className="ml-auto inline-flex items-center gap-1 text-muted-foreground hover:text-destructive" onClick={() => set({ password: "", totp: "", note: "" })}>
            <Trash2 className="size-3.5" />Alle leeren
          </button>
        ) : null}
      </div>
    </>
  );
}

export function isSecretEmpty(s: AccountSecret) {
  return !s.password && !s.totp && !s.note;
}
