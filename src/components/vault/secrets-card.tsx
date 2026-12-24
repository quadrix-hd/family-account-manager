"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Link2, Lock, LockKeyhole, Pencil, ShieldCheck, StickyNote } from "lucide-react";
import type { AccountSecret } from "@/lib/crypto/vault";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/copy-button";
import { relativeTime } from "@/lib/utils";
import { TotpCode } from "./totp-code";
import { ShareDialog, type ShareSource } from "./share-dialog";
import { useVault } from "./vault-provider";

/** Zeigt die Ende-zu-Ende-verschlüsselten Zugangsdaten eines Accounts – entschlüsselt nur im Browser. */
export function SecretsCard({
  source, envelope, publicUrl, activeShares, sharesEnabled,
}: { source: ShareSource; envelope: string | null; publicUrl: string; activeShares: number; sharesEnabled: boolean }) {
  const vault = useVault();
  const [secret, setSecret] = useState<AccountSecret | null>(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    if (vault.status !== "unlocked") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- beim Sperren sofort aus dem Speicher entfernen
      setSecret(null);
      setShow(false);
      setShowNote(false);
      setError("");
      return;
    }
    if (!envelope) return setSecret({});
    vault.decrypt(source.accountId, envelope).then(
      (s) => alive && setSecret(s),
      () => alive && setError("Entschlüsseln fehlgeschlagen"),
    );
    return () => {
      alive = false;
    };
  }, [vault, envelope, source.accountId]);

  const [shareSecret, setShareSecret] = useState<AccountSecret | null>(null);
  const openShare = async () => {
    if (!sharesEnabled) return toast.error("Freigaben sind nicht eingerichtet (siehe Einstellungen).");
    let s: AccountSecret | null = null;
    if (envelope) {
      if (!(await vault.ensureUnlocked())) return;
      // Erst entschlüsseln, dann Dialog öffnen – sonst ist das Passwort nicht vorausgewählt
      try {
        s = await vault.decrypt(source.accountId, envelope);
      } catch {
        return toast.error("Zugangsdaten konnten nicht entschlüsselt werden.");
      }
    }
    setShareSecret(s);
    setShareOpen(true);
  };

  const locked = vault.status !== "unlocked";
  const hasData = !!envelope;

  return (
    <Card className={hasData ? "border-primary/25" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LockKeyhole className="size-4 text-primary" />Zugangsdaten</CardTitle>
        <div className="flex gap-1.5">
          {vault.status !== "disabled" ? (
            <Button size="sm" variant="outline" onClick={openShare}><Link2 />Teilen{activeShares ? <span className="rounded bg-primary/15 px-1 text-[11px] text-primary">{activeShares}</span> : null}</Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="pt-3">
        {!hasData ? (
          <div className="flex flex-col items-start gap-3 text-sm sm:flex-row sm:items-center">
            <p className="flex-1 text-muted-foreground">Noch kein Passwort im Tresor hinterlegt.</p>
            <Button asChild size="sm" variant="outline"><Link href={`/accounts/${source.accountId}/edit`}><Pencil />Hinzufügen</Link></Button>
          </div>
        ) : locked ? (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-3">
              <span className="font-mono text-lg tracking-widest text-muted-foreground/60 select-none">••••••••••••</span>
            </div>
            <Button size="sm" onClick={() => void vault.ensureUnlocked()}><Lock />{vault.status === "uninitialized" ? "Tresor einrichten" : "Entsperren"}</Button>
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-3 text-sm sm:flex-row sm:items-center">
            <p className="flex-1 text-destructive">Die Zugangsdaten konnten nicht entschlüsselt werden (anderer Tresor oder beschädigt).</p>
            <Button asChild size="sm" variant="outline"><Link href={`/accounts/${source.accountId}/edit`}><Pencil />Neu eingeben</Link></Button>
          </div>
        ) : secret ? (
          <dl className="divide-y">
            <div className="grid grid-cols-[minmax(0,160px)_1fr] items-center gap-4 py-3 sm:grid-cols-[200px_1fr]">
              <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><KeyRound className="size-4" />Passwort</dt>
              <dd className="flex min-w-0 items-center gap-1.5">
                {secret.password ? (
                  <>
                    <span className="truncate font-mono text-[15px]">{show ? secret.password : "•".repeat(Math.min(16, secret.password.length))}</span>
                    <button onClick={() => setShow((s) => !s)} className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={show ? "Passwort verbergen" : "Passwort anzeigen"}>
                      {show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                    <CopyButton value={secret.password} label="Passwort" />
                    {secret.pwChangedAt ? <span className="ml-1 hidden text-xs text-muted-foreground sm:inline">geändert {relativeTime(secret.pwChangedAt)}</span> : null}
                  </>
                ) : <span className="text-muted-foreground">–</span>}
              </dd>
            </div>
            {secret.totp ? (
              <div className="grid grid-cols-[minmax(0,160px)_1fr] items-center gap-4 py-3 sm:grid-cols-[200px_1fr]">
                <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><ShieldCheck className="size-4" />2FA-Code</dt>
                <dd><TotpCode secret={secret.totp} /></dd>
              </div>
            ) : null}
            {secret.note ? (
              <div className="grid grid-cols-[minmax(0,160px)_1fr] items-start gap-4 py-3 sm:grid-cols-[200px_1fr]">
                <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><StickyNote className="size-4" />Geheime Notiz</dt>
                <dd className="text-sm">
                  {showNote ? <p className="whitespace-pre-wrap">{secret.note}</p> : <button className="text-primary hover:underline" onClick={() => setShowNote(true)}>Anzeigen</button>}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Entschlüssele …</p>
        )}
      </CardContent>
      {shareOpen ? <ShareDialog source={source} secret={shareSecret} publicUrl={publicUrl} open={shareOpen} onOpenChange={(o) => { setShareOpen(o); if (!o) setShareSecret(null); }} /> : null}
    </Card>
  );
}
