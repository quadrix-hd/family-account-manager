"use client";

import { useEffect, useState } from "react";
import { AtSign, Eye, EyeOff, Globe, KeyRound, Link2Off, Loader2, LockKeyhole, MessageSquare, ShieldCheck, StickyNote, User } from "lucide-react";
import { decryptShare, type SharePayload } from "@/lib/crypto/vault";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/copy-button";
import { TotpCode } from "@/components/vault/totp-code";
import { formatDate, hostname, safeHref } from "@/lib/utils";

type Props = { slug: string; valid: boolean; hasPassphrase: boolean; expiresAt: string | null; remaining: number | null };

function Invalid({ text }: { text: string }) {
  return (
    <div className="rounded-xl border bg-card/80 p-8 text-center shadow-xl backdrop-blur">
      <Link2Off className="mx-auto size-8 text-muted-foreground" />
      <h1 className="mt-4 text-lg font-semibold">Link nicht verfügbar</h1>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Row({ icon: Icon, label, value, secret, children }: { icon: React.ElementType; label: string; value?: string; secret?: boolean; children?: React.ReactNode }) {
  const [show, setShow] = useState(!secret);
  return (
    <div className="grid gap-1 py-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</span>
      {children ?? (
        <div className="flex items-center gap-1.5">
          <span className={`min-w-0 flex-1 break-all ${secret ? "font-mono text-[15px]" : "text-[15px]"}`}>{show ? value : "•".repeat(Math.min(16, value?.length ?? 8))}</span>
          {secret ? (
            <button onClick={() => setShow((s) => !s)} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent" aria-label={show ? "Verbergen" : "Anzeigen"}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          ) : null}
          <CopyButton value={value ?? ""} label={label} className="size-7" />
        </div>
      )}
    </div>
  );
}

export function ShareView({ slug, valid, hasPassphrase, expiresAt, remaining }: Props) {
  const [fragment, setFragment] = useState<string | null>(null);
  const [cipher, setCipher] = useState<{ ciphertext: string; passSalt: string | null; remainingViews: number | null; expiresAt: string | null } | null>(null);
  const [data, setData] = useState<SharePayload | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Schlüssel aus dem URL-Fragment lesen (nur im Browser vorhanden)
    setFragment(window.location.hash.slice(1) || "");
  }, []);

  const tryDecrypt = async (c: NonNullable<typeof cipher>) => {
    try {
      const d = await decryptShare(c.ciphertext, fragment!, passphrase || undefined, c.passSalt || undefined);
      setData(d);
      // Schlüssel aus der Adresszeile entfernen
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      setError(c.passSalt ? "Passphrase falsch – bitte erneut versuchen." : "Entschlüsseln fehlgeschlagen. Ist der Link vollständig kopiert?");
    }
  };

  const reveal = async () => {
    setBusy(true);
    setError("");
    try {
      // Chiffretext nur EINMAL holen (zählt als Aufruf), Passphrase-Versuche danach lokal
      let c = cipher;
      if (!c) {
        const r = await fetch("/api/share/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }) });
        if (r.status === 429) throw new Error("Zu viele Versuche. Bitte später erneut.");
        if (!r.ok) throw new Error("Der Link ist abgelaufen, wurde widerrufen oder bereits verwendet.");
        c = await r.json();
        setCipher(c);
      }
      await tryDecrypt(c!);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!valid && !data) return <Invalid text="Der Link ist abgelaufen, wurde widerrufen oder bereits vollständig verwendet. Bitte frag nach einem neuen Link." />;
  if (fragment === "") return <Invalid text="Der Link ist unvollständig – der Teil nach dem „#“ fehlt. Bitte den kompletten Link kopieren." />;

  if (!data)
    return (
      <div className="rounded-xl border bg-card/80 p-6 shadow-xl backdrop-blur">
        <div className="mb-1 grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><LockKeyhole className="size-5" /></div>
        <h1 className="mt-3 text-lg font-semibold">Jemand hat Zugangsdaten mit dir geteilt</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {remaining === 1 ? "Dieser Link kann nur ein einziges Mal geöffnet werden – lies bzw. kopiere die Daten direkt. " : remaining ? `Noch ${remaining} Aufrufe möglich. ` : ""}
          {expiresAt ? `Gültig bis ${formatDate(expiresAt, true)} Uhr.` : ""}
        </p>
        <div className="mt-5 grid gap-3">
          {hasPassphrase ? (
            <Input type="password" placeholder="Passphrase" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoFocus aria-label="Passphrase" />
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button onClick={reveal} disabled={busy || fragment === null || (hasPassphrase && !passphrase)} size="lg">
            {busy ? <Loader2 className="animate-spin" /> : <Eye />}Zugangsdaten anzeigen
          </Button>
        </div>
      </div>
    );

  const url = safeHref(data.loginUrl);
  return (
    <div className="rounded-xl border bg-card/80 p-6 shadow-xl backdrop-blur">
      <div className="flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl bg-success/10 text-success"><ShieldCheck className="size-5" /></div>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold">{data.title}</h1>
          {data.provider ? <p className="text-sm text-muted-foreground">{data.provider}</p> : null}
        </div>
      </div>
      {data.message ? (
        <div className="mt-4 flex gap-2 rounded-lg border bg-muted/40 p-3 text-sm"><MessageSquare className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><p className="whitespace-pre-wrap">{data.message}</p></div>
      ) : null}
      <div className="mt-2 divide-y">
        {url ? (
          <Row icon={Globe} label="Login-Seite">
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-[15px] text-primary hover:underline">{hostname(url)} ↗</a>
          </Row>
        ) : null}
        {data.email ? <Row icon={AtSign} label="E-Mail" value={data.email} /> : null}
        {data.username ? <Row icon={User} label="Benutzername" value={data.username} /> : null}
        {data.password ? <Row icon={KeyRound} label="Passwort" value={data.password} secret /> : null}
        {data.totp ? <Row icon={ShieldCheck} label="2FA-Code"><TotpCode secret={data.totp} /></Row> : null}
        {data.note ? <Row icon={StickyNote} label="Notiz"><p className="text-sm whitespace-pre-wrap">{data.note}</p></Row> : null}
      </div>
      <p className="mt-4 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
        {cipher?.remainingViews === 0
          ? "Dieser Link ist jetzt verbraucht. Speichere die Daten bei Bedarf in deinem Passwortmanager."
          : "Schließe diese Seite, wenn du fertig bist. Teile den Link nicht weiter."}
      </p>
    </div>
  );
}
