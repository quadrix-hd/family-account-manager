import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Download, KeyRound, Loader2, LockKeyhole, ShieldCheck, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { useLocale, useT } from "@/lib/i18n/client";
import { INTL_LOCALE } from "@/lib/i18n/config";
import { useVault } from "./vault-provider";

/** Strength score 0–4; the label comes from t.vault.strength[`s${score}`]. */
export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4 } {
  let s = 0;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length < 12) s = Math.min(s, 1);
  return { score: s as 0 | 1 | 2 | 3 | 4 };
}

export function StrengthBar({ pw }: { pw: string }) {
  const t = useT();
  if (!pw) return null;
  const { score } = passwordStrength(pw);
  const label = t.vault.strength[`s${score}`];
  const color = ["bg-destructive", "bg-destructive", "bg-warning", "bg-success", "bg-success"][score];
  return (
    <div className="flex items-center gap-2">
      <div className="flex flex-1 gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-1 flex-1 rounded-full ${i < score ? color : "bg-muted"}`} />
        ))}
      </div>
      <span className="w-20 text-right text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function RecoveryKeyBox({ value }: { value: string }) {
  const t = useT();
  const locale = useLocale();
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-2">
      <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 text-center font-mono text-[15px] leading-relaxed tracking-wider break-all select-all">
        {value}
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(value).catch(() => undefined);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check /> : <Copy />}{t.common.copy}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const blob = new Blob(
              [t.vault.recoveryFile(value, new Date().toLocaleString(INTL_LOCALE[locale]))],
              { type: "text/plain" },
            );
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = t.vault.recoveryFileName;
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          <Download />{t.vault.downloadFile}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>{t.vault.print}</Button>
      </div>
    </div>
  );
}

export function UnlockDialog({ onClose, onRecover }: { onClose: (ok: boolean) => void; onRecover: () => void }) {
  const { unlock } = useVault();
  const t = useT();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <div className="mb-2 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><LockKeyhole className="size-5" /></div>
          <DialogTitle>{t.vault.unlockTitle}</DialogTitle>
          <DialogDescription>{t.vault.unlockDescription}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr("");
            try {
              await unlock(pw);
              setPw("");
              onClose(true);
            } catch (x) {
              setErr((x as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Input type="password" autoFocus autoComplete="current-password" placeholder={t.vault.masterPassword} value={pw} onChange={(e) => setPw(e.target.value)} aria-label={t.vault.masterPassword} aria-invalid={!!err} />
          {err ? <p className="text-sm text-destructive">{err}</p> : null}
          <Button type="submit" disabled={busy || !pw}>{busy ? <Loader2 className="animate-spin" /> : <KeyRound />}{t.vault.unlock}</Button>
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={onRecover}>
            {t.vault.forgotPassword}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SetupDialog({ onClose }: { onClose: (ok: boolean) => void }) {
  const { setup } = useVault();
  const t = useT();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState("");
  const [saved, setSaved] = useState(false);
  const strong = passwordStrength(pw).score >= 2;

  return (
    <Dialog open onOpenChange={(o) => !o && !recoveryKey && onClose(false)}>
      <DialogContent className="max-w-lg" onInteractOutside={(e) => recoveryKey && e.preventDefault()}>
        {!recoveryKey ? (
          <>
            <DialogHeader>
              <div className="mb-2 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="size-5" /></div>
              <DialogTitle>{t.vault.setupTitle}</DialogTitle>
              <DialogDescription>{t.vault.setupDescription}</DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (pw !== pw2) return toast.error(t.vault.passwordsMismatch);
                setBusy(true);
                try {
                  setRecoveryKey(await setup(pw));
                  setPw("");
                  setPw2("");
                } catch (x) {
                  toast.error((x as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label={t.vault.masterPassword} hint={t.vault.masterPasswordHint}>
                <Input type="password" autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label={t.vault.newMasterPassword} />
              </Field>
              <StrengthBar pw={pw} />
              <Field label={t.vault.repeat} error={pw2 && pw !== pw2 ? [t.vault.mismatch] : undefined}>
                <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-label={t.vault.repeatMasterPassword} />
              </Field>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => onClose(false)}>{t.common.cancel}</Button>
                <Button type="submit" disabled={busy || !strong || pw !== pw2}>{busy ? <Loader2 className="animate-spin" /> : null}{t.vault.createVault}</Button>
              </DialogFooter>
            </form>
          </>
        ) : (
          <>
            <DialogHeader>
              <div className="mb-2 grid size-10 place-items-center rounded-xl bg-warning/10 text-warning"><TriangleAlert className="size-5" /></div>
              <DialogTitle>{t.vault.saveRecoveryTitle}</DialogTitle>
              <DialogDescription>
                {t.vault.saveRecoveryLead}<b>{t.vault.saveRecoveryOnly}</b>{t.vault.saveRecoveryRest}
              </DialogDescription>
            </DialogHeader>
            <RecoveryKeyBox value={recoveryKey} />
            <label className="flex items-start gap-2.5 text-sm">
              <Checkbox checked={saved} onCheckedChange={(c) => setSaved(!!c)} className="mt-0.5" />
              {t.vault.recoverySaved}
            </label>
            <DialogFooter>
              <Button disabled={!saved} onClick={() => onClose(true)}>{t.common.done}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RecoveryDialog({ onClose }: { onClose: (ok: boolean) => void }) {
  const { recover } = useVault();
  const t = useT();
  const [rk, setRk] = useState("");
  const [pw, setPw] = useState("");
  const [loginPw, setLoginPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.vault.recoverTitle}</DialogTitle>
          <DialogDescription>{t.vault.recoverDescription}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr("");
            try {
              await recover(rk, pw, loginPw);
              toast.success(t.vault.newPasswordSet);
              onClose(true);
            } catch (x) {
              setErr((x as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label={t.vault.recoveryKey}>
            <Input value={rk} onChange={(e) => setRk(e.target.value)} placeholder="XXXX-XXXX-…" className="font-mono" autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus aria-label={t.vault.recoveryKey} />
          </Field>
          <Field label={t.vault.newMasterPassword}>
            <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label={t.vault.newMasterPassword} />
          </Field>
          <StrengthBar pw={pw} />
          <Field label={t.common.reauth.password} hint={t.common.reauth.passwordHint}>
            <Input type="password" autoComplete="current-password" value={loginPw} onChange={(e) => setLoginPw(e.target.value)} aria-label={t.common.reauth.password} />
          </Field>
          {err ? <p className="text-sm text-destructive">{err}</p> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onClose(false)}>{t.common.cancel}</Button>
            <Button type="submit" disabled={busy || !rk || !loginPw || passwordStrength(pw).score < 2}>{busy ? <Loader2 className="animate-spin" /> : null}{t.vault.unlock}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { RecoveryKeyBox };
