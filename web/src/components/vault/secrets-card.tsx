import { Link } from "react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Link2, Lock, LockKeyhole, Pencil, ShieldCheck, StickyNote } from "lucide-react";
import type { AccountSecret } from "@/lib/crypto/vault";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/copy-button";
import { relativeTime } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";
import { TotpCode } from "./totp-code";
import { ShareDialog, type ShareSource } from "./share-dialog";
import { useVault } from "./vault-provider";

/** Shows an account's end-to-end encrypted credentials – decrypted in the browser only. */
export function SecretsCard({
  source, envelope, hasSecret, publicUrl, activeShares, sharesEnabled = true, onShareCreated,
}: {
  source: ShareSource;
  /** encrypted envelope (from GET /api/accounts/{id}); undefined while it is still loading */
  envelope: string | null | undefined;
  /** from the snapshot – known before the envelope is loaded */
  hasSecret: boolean;
  publicUrl: string;
  activeShares: number;
  sharesEnabled?: boolean;
  onShareCreated?: () => void;
}) {
  const vault = useVault();
  const t = useT();
  const locale = useLocale();
  const [secret, setSecret] = useState<AccountSecret | null>(null);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    if (vault.status !== "unlocked") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- remove from memory immediately when locking
      setSecret(null);
      setShow(false);
      setShowNote(false);
      setError("");
      return;
    }
    if (envelope === undefined) return; // still loading
    if (!envelope) return setSecret({});
    vault.decrypt(source.accountId, envelope).then(
      (s) => alive && setSecret(s),
      () => alive && setError(t.vault.decryptFailed),
    );
    return () => {
      alive = false;
    };
  }, [vault, envelope, source.accountId, t]);

  const [shareSecret, setShareSecret] = useState<AccountSecret | null>(null);
  const openShare = async () => {
    if (!sharesEnabled) return toast.error(t.vault.sharesNotSetUp);
    let s: AccountSecret | null = null;
    if (hasSecret && envelope === undefined) return; // envelope still loading
    if (envelope) {
      if (!(await vault.ensureUnlocked())) return;
      // Decrypt first, then open the dialog – otherwise the password is not preselected
      try {
        s = await vault.decrypt(source.accountId, envelope);
      } catch {
        return toast.error(t.vault.decryptFailedToast);
      }
    }
    setShareSecret(s);
    setShareOpen(true);
  };

  const locked = vault.status !== "unlocked";
  const hasData = hasSecret || !!envelope;

  return (
    <Card className={hasData ? "border-primary/25" : undefined}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LockKeyhole className="size-4 text-primary" />{t.vault.credentials}</CardTitle>
        <div className="flex gap-1.5">
          {vault.status !== "disabled" ? (
            <Button size="sm" variant="outline" onClick={openShare}><Link2 />{t.vault.share}{activeShares ? <span className="rounded bg-primary/15 px-1 text-[11px] text-primary">{activeShares}</span> : null}</Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="pt-3">
        {!hasData ? (
          <div className="flex flex-col items-start gap-3 text-sm sm:flex-row sm:items-center">
            <p className="flex-1 text-muted-foreground">{t.vault.noPassword}</p>
            <Button asChild size="sm" variant="outline"><Link to={`/accounts/${source.accountId}/edit`}><Pencil />{t.vault.add}</Link></Button>
          </div>
        ) : locked ? (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-3">
              <span className="font-mono text-lg tracking-widest text-muted-foreground/60 select-none">••••••••••••</span>
            </div>
            <Button size="sm" onClick={() => void vault.ensureUnlocked()}><Lock />{vault.status === "uninitialized" ? t.vault.setup : t.vault.unlock}</Button>
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-3 text-sm sm:flex-row sm:items-center">
            <p className="flex-1 text-destructive">{t.vault.decryptFailedLong}</p>
            <Button asChild size="sm" variant="outline"><Link to={`/accounts/${source.accountId}/edit`}><Pencil />{t.vault.reenter}</Link></Button>
          </div>
        ) : secret ? (
          <dl className="divide-y">
            <div className="grid grid-cols-[minmax(0,160px)_1fr] items-center gap-4 py-3 sm:grid-cols-[200px_1fr]">
              <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><KeyRound className="size-4" />{t.vault.password}</dt>
              <dd className="flex min-w-0 items-center gap-1.5">
                {secret.password ? (
                  <>
                    <span className="truncate font-mono text-[15px]">{show ? secret.password : "•".repeat(Math.min(16, secret.password.length))}</span>
                    <button onClick={() => setShow((s) => !s)} className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={show ? t.vault.hidePassword : t.vault.showPassword}>
                      {show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    </button>
                    <CopyButton value={secret.password} label={t.vault.password} />
                    {secret.pwChangedAt ? <span className="ml-1 hidden text-xs text-muted-foreground sm:inline">{t.vault.changedAgo(relativeTime(locale, secret.pwChangedAt))}</span> : null}
                  </>
                ) : <span className="text-muted-foreground">–</span>}
              </dd>
            </div>
            {secret.totp ? (
              <div className="grid grid-cols-[minmax(0,160px)_1fr] items-center gap-4 py-3 sm:grid-cols-[200px_1fr]">
                <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><ShieldCheck className="size-4" />{t.vault.totpCode}</dt>
                <dd><TotpCode secret={secret.totp} /></dd>
              </div>
            ) : null}
            {secret.note ? (
              <div className="grid grid-cols-[minmax(0,160px)_1fr] items-start gap-4 py-3 sm:grid-cols-[200px_1fr]">
                <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><StickyNote className="size-4" />{t.vault.secretNote}</dt>
                <dd className="text-sm">
                  {showNote ? <p className="whitespace-pre-wrap">{secret.note}</p> : <button className="text-primary hover:underline" onClick={() => setShowNote(true)}>{t.common.show}</button>}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{t.vault.decrypting}</p>
        )}
      </CardContent>
      {shareOpen ? <ShareDialog source={source} secret={shareSecret} publicUrl={publicUrl} open={shareOpen} onCreated={onShareCreated} onOpenChange={(o) => { setShareOpen(o); if (!o) setShareSecret(null); }} /> : null}
    </Card>
  );
}
