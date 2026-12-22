"use client";
import { useState } from "react";
import { toast } from "sonner";
import { KeyRound, Loader2, Lock, LockOpen, RotateCcw, ShieldPlus } from "lucide-react";
import { useVault } from "@/components/vault/vault-provider";
import { RecoveryKeyBox, StrengthBar, passwordStrength } from "@/components/vault/vault-dialogs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDate } from "@/lib/utils";

export function VaultSettings() {
  const v = useVault();
  const [dlg, setDlg] = useState<null | "pw" | "rk">(null);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [newRk, setNewRk] = useState("");

  const close = () => {
    setDlg(null);
    setOldPw("");
    setNewPw("");
    setNewRk("");
  };

  if (v.status === "disabled")
    return <p className="text-sm text-muted-foreground">Nicht eingerichtet – <code className="font-mono">BASEROW_SYSTEM_TABLE_ID</code> fehlt in der .env.</p>;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {v.status === "unlocked" ? <Badge tone="success"><LockOpen />Entsperrt</Badge> : v.status === "locked" ? <Badge tone="neutral"><Lock />Gesperrt</Badge> : <Badge tone="warning">Noch nicht eingerichtet</Badge>}
        {v.meta ? <span className="text-xs text-muted-foreground">Erstellt {formatDate(v.meta.createdAt)} · Argon2id {v.meta.kdf.m / 1024} MiB / {v.meta.kdf.t} Iterationen · AES-256-GCM</span> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {v.status === "uninitialized" ? (
          <Button onClick={() => void v.ensureUnlocked()}><ShieldPlus />Tresor einrichten</Button>
        ) : (
          <>
            {v.status === "unlocked" ? <Button variant="outline" size="sm" onClick={v.lock}><Lock />Jetzt sperren</Button> : <Button variant="outline" size="sm" onClick={() => void v.ensureUnlocked()}><LockOpen />Entsperren</Button>}
            <Button variant="outline" size="sm" onClick={() => setDlg("pw")}><KeyRound />Master-Passwort ändern</Button>
            <Button variant="outline" size="sm" onClick={() => setDlg("rk")}><RotateCcw />Neuen Wiederherstellungsschlüssel</Button>
          </>
        )}
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">Automatisch sperren nach</span>
        <NativeSelect value={v.autoLockMinutes} onChange={(e) => v.setAutoLockMinutes(Number(e.target.value))} className="h-8 w-auto text-[13px]" aria-label="Auto-Lock">
          {[1, 5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} Min. Inaktivität</option>)}
        </NativeSelect>
      </div>

      <Dialog open={dlg === "pw"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Master-Passwort ändern</DialogTitle>
            <DialogDescription>Die gespeicherten Daten bleiben unverändert – nur der Tresor-Schlüssel wird neu verpackt.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await v.changePassword(oldPw, newPw);
                toast.success("Master-Passwort geändert");
                close();
              } catch (x) {
                toast.error((x as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Aktuelles Master-Passwort"><Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></Field>
            <Field label="Neues Master-Passwort"><Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" /></Field>
            <StrengthBar pw={newPw} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>Abbrechen</Button>
              <Button type="submit" disabled={busy || !oldPw || passwordStrength(newPw).score < 2}>{busy ? <Loader2 className="animate-spin" /> : null}Ändern</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "rk"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Neuer Wiederherstellungsschlüssel</DialogTitle>
            <DialogDescription>Der bisherige Schlüssel wird damit ungültig.</DialogDescription>
          </DialogHeader>
          {!newRk ? (
            <form
              className="grid gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  setNewRk(await v.regenerateRecovery(oldPw));
                  setOldPw("");
                } catch (x) {
                  toast.error((x as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label="Master-Passwort zur Bestätigung"><Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></Field>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>Abbrechen</Button>
                <Button type="submit" disabled={busy || !oldPw}>{busy ? <Loader2 className="animate-spin" /> : null}Erzeugen</Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <RecoveryKeyBox value={newRk} />
              <DialogFooter><Button onClick={close}>Gesichert – Fertig</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
