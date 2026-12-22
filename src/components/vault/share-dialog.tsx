"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Link2, Loader2, Share2, ShieldCheck, TriangleAlert } from "lucide-react";
import { createShareLink } from "@/app/actions/shares";
import { encryptShare, type AccountSecret, type SharePayload } from "@/lib/crypto/vault";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export type ShareSource = {
  accountId: number;
  title: string;
  provider?: string;
  loginUrl?: string;
  username?: string;
  email?: string;
};

type FieldKey = "loginUrl" | "username" | "email" | "password" | "totp" | "note";
const LABELS: Record<FieldKey, string> = {
  loginUrl: "Login-URL",
  username: "Benutzername",
  email: "Login-E-Mail",
  password: "Passwort",
  totp: "2FA-Secret (Empfänger kann Codes erzeugen)",
  note: "Geheime Notiz",
};

const EXPIRY = [
  { h: 1, l: "1 Stunde" },
  { h: 24, l: "24 Stunden" },
  { h: 72, l: "3 Tage" },
  { h: 168, l: "7 Tage" },
];

export function ShareDialog({
  source, secret, publicUrl, open, onOpenChange,
}: { source: ShareSource; secret: AccountSecret | null; publicUrl: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const available: Record<FieldKey, string | undefined> = {
    loginUrl: source.loginUrl,
    username: source.username,
    email: source.email,
    password: secret?.password,
    totp: secret?.totp,
    note: secret?.note,
  };
  const [fields, setFields] = useState<Record<FieldKey, boolean>>({
    loginUrl: !!source.loginUrl, username: !!source.username, email: !!source.email, password: !!secret?.password, totp: false, note: false,
  });
  const [expiry, setExpiry] = useState(24);
  const [views, setViews] = useState("1");
  const [passphrase, setPassphrase] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Dialog zurücksetzen
      setLink("");
      setPassphrase("");
    }
  }, [open]);

  const selected = (Object.keys(fields) as FieldKey[]).filter((k) => fields[k] && available[k]);

  const create = async () => {
    setBusy(true);
    try {
      const payload: SharePayload = { title: source.title, provider: source.provider, message: message.trim() || undefined };
      for (const k of selected) payload[k] = available[k];
      const enc = await encryptShare(payload, passphrase || undefined);
      const r = await createShareLink({
        ciphertext: enc.ciphertext,
        passSalt: enc.passSalt,
        label: source.title,
        accountRowId: source.accountId,
        expiresInHours: expiry,
        maxViews: views === "0" ? null : Number(views),
      });
      if (!r.ok || !r.data) throw new Error(r.ok ? "Fehler" : r.error);
      const base = publicUrl || window.location.origin;
      setLink(`${base}${r.data.path}#${enc.fragment}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="mb-2 grid size-10 place-items-center rounded-xl bg-primary/10 text-primary"><Link2 className="size-5" /></div>
          <DialogTitle>Zugangsdaten teilen</DialogTitle>
          <DialogDescription>
            Es entsteht ein Link, der nur die ausgewählten Daten enthält. Er ist Ende-zu-Ende-verschlüsselt: Der Schlüssel steht hinter dem „#“
            und wird nie an den Server übertragen.
          </DialogDescription>
        </DialogHeader>

        {!link ? (
          <div className="grid gap-4">
            <div className="grid gap-2 rounded-lg border bg-background/40 p-3">
              <span className="text-[13px] font-medium">Inhalt</span>
              {(Object.keys(LABELS) as FieldKey[]).map((k) => (
                <label key={k} className={cn("flex items-center gap-2.5 text-sm", !available[k] && "opacity-40")}>
                  <Checkbox checked={fields[k] && !!available[k]} disabled={!available[k]} onCheckedChange={(c) => setFields((f) => ({ ...f, [k]: !!c }))} />
                  <span className="flex-1">{LABELS[k]}</span>
                  <span className="max-w-40 truncate font-mono text-xs text-muted-foreground">
                    {!available[k] ? "nicht hinterlegt" : k === "password" || k === "totp" || k === "note" ? "••••••" : available[k]}
                  </span>
                </label>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Gültig für" htmlFor="share-expiry">
                <NativeSelect id="share-expiry" value={expiry} onChange={(e) => setExpiry(Number(e.target.value))}>
                  {EXPIRY.map((x) => <option key={x.h} value={x.h}>{x.l}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Max. Aufrufe" htmlFor="share-views">
                <NativeSelect id="share-views" value={views} onChange={(e) => setViews(e.target.value)}>
                  <option value="1">1× (Einmal-Link)</option>
                  <option value="3">3×</option>
                  <option value="10">10×</option>
                  <option value="0">unbegrenzt bis Ablauf</option>
                </NativeSelect>
              </Field>
            </div>
            <Field label="Passphrase (optional)" htmlFor="share-pass" hint="Zusätzlicher Schutz – auf einem anderen Weg mitteilen (z. B. Anruf).">
              <Input id="share-pass" type="text" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Nachricht (optional)" htmlFor="share-msg">
              <Textarea id="share-msg" value={message} onChange={(e) => setMessage(e.target.value)} rows={2} placeholder="z. B. Bitte nach dem Login das Passwort ändern" />
            </Field>
            <DialogFooter>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>Abbrechen</Button>
              <Button onClick={create} disabled={busy || selected.length === 0}>{busy ? <Loader2 className="animate-spin" /> : <Link2 />}Link erstellen</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="flex gap-2">
              <Input readOnly value={link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Freigabe-Link" />
              <Button
                onClick={async () => {
                  await navigator.clipboard.writeText(link).catch(() => toast.error("Kopieren nicht möglich"));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? <Check /> : <Copy />}Kopieren
              </Button>
            </div>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <Button variant="outline" onClick={() => navigator.share({ title: `Zugang: ${source.title}`, url: link }).catch(() => undefined)}>
                <Share2 />Über App teilen (WhatsApp, Signal …)
              </Button>
            ) : null}
            <div className="grid gap-1.5 rounded-lg border border-success/30 bg-success/5 p-3 text-[13px]">
              <span className="flex items-center gap-2 font-medium text-success"><ShieldCheck className="size-4" />Link erstellt</span>
              <span className="text-muted-foreground">
                Gültig {EXPIRY.find((x) => x.h === expiry)?.l}, {views === "0" ? "beliebig oft" : views === "1" ? "nur einmal" : `${views}× `} abrufbar.
                Widerrufen jederzeit unter „Freigaben“.
              </span>
            </div>
            {passphrase ? (
              <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-[13px]">
                <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>Passphrase <b className="font-mono">{passphrase}</b> separat mitteilen – nicht in derselben Nachricht wie den Link.</span>
              </div>
            ) : null}
            <DialogFooter><Button onClick={() => onOpenChange(false)}>Fertig</Button></DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
