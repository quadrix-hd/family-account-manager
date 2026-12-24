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
import { formatDate } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";

export function VaultSettings() {
  const v = useVault();
  const t = useT();
  const tv = t.settings.vault;
  const locale = useLocale();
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
    return <p className="text-sm text-muted-foreground">{tv.disabledBefore}<code className="font-mono">BASEROW_SYSTEM_TABLE_ID</code>{tv.disabledAfter}</p>;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {v.status === "unlocked" ? <Badge tone="success"><LockOpen />{tv.unlocked}</Badge> : v.status === "locked" ? <Badge tone="neutral"><Lock />{tv.locked}</Badge> : <Badge tone="warning">{tv.uninitialized}</Badge>}
        {v.meta ? <span className="text-xs text-muted-foreground">{tv.details(formatDate(locale, v.meta.createdAt), v.meta.kdf.m / 1024, v.meta.kdf.t)}</span> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {v.status === "uninitialized" ? (
          <Button onClick={() => void v.ensureUnlocked()}><ShieldPlus />{tv.setUp}</Button>
        ) : (
          <>
            {v.status === "unlocked" ? <Button variant="outline" size="sm" onClick={v.lock}><Lock />{tv.lockNow}</Button> : <Button variant="outline" size="sm" onClick={() => void v.ensureUnlocked()}><LockOpen />{tv.unlock}</Button>}
            <Button variant="outline" size="sm" onClick={() => setDlg("pw")}><KeyRound />{tv.changePassword}</Button>
            <Button variant="outline" size="sm" onClick={() => setDlg("rk")}><RotateCcw />{tv.newRecoveryKey}</Button>
          </>
        )}
      </div>
      <div className="flex items-center gap-3 text-sm">
        <span className="text-muted-foreground">{tv.autoLockAfter}</span>
        <NativeSelect value={v.autoLockMinutes} onChange={(e) => v.setAutoLockMinutes(Number(e.target.value))} className="h-8 w-auto text-[13px]" aria-label={tv.autoLockLabel}>
          {[1, 5, 15, 30, 60].map((m) => <option key={m} value={m}>{tv.autoLockOption(m)}</option>)}
        </NativeSelect>
      </div>

      <Dialog open={dlg === "pw"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tv.changePassword}</DialogTitle>
            <DialogDescription>{tv.changePasswordDescription}</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await v.changePassword(oldPw, newPw);
                toast.success(tv.passwordChanged);
                close();
              } catch (x) {
                toast.error((x as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label={tv.currentPassword}><Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></Field>
            <Field label={tv.newPassword}><Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" /></Field>
            <StrengthBar pw={newPw} />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
              <Button type="submit" disabled={busy || !oldPw || passwordStrength(newPw).score < 2}>{busy ? <Loader2 className="animate-spin" /> : null}{tv.change}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "rk"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{tv.recoveryTitle}</DialogTitle>
            <DialogDescription>{tv.recoveryDescription}</DialogDescription>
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
              <Field label={tv.confirmPassword}><Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></Field>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
                <Button type="submit" disabled={busy || !oldPw}>{busy ? <Loader2 className="animate-spin" /> : null}{tv.generate}</Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <RecoveryKeyBox value={newRk} />
              <DialogFooter><Button onClick={close}>{tv.savedDone}</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
