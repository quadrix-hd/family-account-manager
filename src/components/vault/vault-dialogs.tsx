"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Download, KeyRound, Loader2, LockKeyhole, ShieldCheck, TriangleAlert } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { useVault } from "./vault-provider";

export function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  let s = 0;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length < 12) s = Math.min(s, 1);
  const labels = ["sehr schwach", "schwach", "ok", "gut", "stark"];
  return { score: s as 0 | 1 | 2 | 3 | 4, label: labels[s] };
}

export function StrengthBar({ pw }: { pw: string }) {
  if (!pw) return null;
  const { score, label } = passwordStrength(pw);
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
          {copied ? <Check /> : <Copy />}Kopieren
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            const blob = new Blob(
              [
                `Family Account Manager – Wiederherstellungsschlüssel\n\n${value}\n\nErstellt: ${new Date().toLocaleString("de-DE")}\n\n` +
                  `Damit kannst du den Tresor entsperren und ein neues Master-Passwort setzen,\nfalls du dein Master-Passwort vergisst. Sicher aufbewahren (ausdrucken, Tresor, Passwortmanager)!\n`,
              ],
              { type: "text/plain" },
            );
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = "tresor-wiederherstellungsschluessel.txt";
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          <Download />Als Datei
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>Drucken</Button>
      </div>
    </div>
  );
}

export function UnlockDialog({ onClose, onRecover }: { onClose: (ok: boolean) => void; onRecover: () => void }) {
  const { unlock } = useVault();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <div className="mb-2 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><LockKeyhole className="size-5" /></div>
          <DialogTitle>Tresor entsperren</DialogTitle>
          <DialogDescription>Das Master-Passwort verlässt deinen Browser nicht.</DialogDescription>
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
          <Input type="password" autoFocus autoComplete="current-password" placeholder="Master-Passwort" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Master-Passwort" aria-invalid={!!err} />
          {err ? <p className="text-sm text-destructive">{err}</p> : null}
          <Button type="submit" disabled={busy || !pw}>{busy ? <Loader2 className="animate-spin" /> : <KeyRound />}Entsperren</Button>
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={onRecover}>
            Master-Passwort vergessen? Mit Wiederherstellungsschlüssel entsperren
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SetupDialog({ onClose }: { onClose: (ok: boolean) => void }) {
  const { setup } = useVault();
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
              <DialogTitle>Tresor einrichten</DialogTitle>
              <DialogDescription>
                Passwörter, 2FA-Codes und geheime Notizen werden in deinem Browser mit diesem Master-Passwort verschlüsselt.
                Server, Baserow und Backups sehen nur verschlüsselte Daten.
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (pw !== pw2) return toast.error("Passwörter stimmen nicht überein");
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
              <Field label="Master-Passwort" hint="Mindestens 12 Zeichen. Nimm etwas anderes als dein Dashboard-Login.">
                <Input type="password" autoFocus autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Neues Master-Passwort" />
              </Field>
              <StrengthBar pw={pw} />
              <Field label="Wiederholen" error={pw2 && pw !== pw2 ? ["Stimmt nicht überein"] : undefined}>
                <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} aria-label="Master-Passwort wiederholen" />
              </Field>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => onClose(false)}>Abbrechen</Button>
                <Button type="submit" disabled={busy || !strong || pw !== pw2}>{busy ? <Loader2 className="animate-spin" /> : null}Tresor erstellen</Button>
              </DialogFooter>
            </form>
          </>
        ) : (
          <>
            <DialogHeader>
              <div className="mb-2 grid size-10 place-items-center rounded-xl bg-warning/10 text-warning"><TriangleAlert className="size-5" /></div>
              <DialogTitle>Wiederherstellungsschlüssel sichern</DialogTitle>
              <DialogDescription>
                Das ist die <b>einzige</b> Möglichkeit, an die Passwörter zu kommen, wenn du dein Master-Passwort vergisst.
                Er wird nur jetzt angezeigt. Ausdrucken oder an einem sicheren Ort ablegen – nicht auf diesem Server.
              </DialogDescription>
            </DialogHeader>
            <RecoveryKeyBox value={recoveryKey} />
            <label className="flex items-start gap-2.5 text-sm">
              <Checkbox checked={saved} onCheckedChange={(c) => setSaved(!!c)} className="mt-0.5" />
              Ich habe den Wiederherstellungsschlüssel sicher aufbewahrt.
            </label>
            <DialogFooter>
              <Button disabled={!saved} onClick={() => onClose(true)}>Fertig</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RecoveryDialog({ onClose }: { onClose: (ok: boolean) => void }) {
  const { recover } = useVault();
  const [rk, setRk] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mit Wiederherstellungsschlüssel entsperren</DialogTitle>
          <DialogDescription>Danach legst du ein neues Master-Passwort fest. Deine Daten bleiben erhalten.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr("");
            try {
              await recover(rk, pw);
              toast.success("Neues Master-Passwort gesetzt");
              onClose(true);
            } catch (x) {
              setErr((x as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Wiederherstellungsschlüssel">
            <Input value={rk} onChange={(e) => setRk(e.target.value)} placeholder="XXXX-XXXX-…" className="font-mono" autoFocus aria-label="Wiederherstellungsschlüssel" />
          </Field>
          <Field label="Neues Master-Passwort">
            <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="Neues Master-Passwort" />
          </Field>
          <StrengthBar pw={pw} />
          {err ? <p className="text-sm text-destructive">{err}</p> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onClose(false)}>Abbrechen</Button>
            <Button type="submit" disabled={busy || !rk || passwordStrength(pw).score < 2}>{busy ? <Loader2 className="animate-spin" /> : null}Entsperren</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export { RecoveryKeyBox };
