"use client";

import { useEffect, useState } from "react";
import { AtSign, Eye, EyeOff, Globe, KeyRound, Link2Off, Loader2, LockKeyhole, MessageSquare, ShieldCheck, StickyNote, User } from "lucide-react";
import { decryptShare, type SharePayload } from "@/lib/crypto/vault";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/copy-button";
import { TotpCode } from "@/components/vault/totp-code";
import { hostname, safeHref } from "@/lib/utils";
import { formatDate } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";

type Props = { slug: string; valid: boolean; hasPassphrase: boolean; expiresAt: string | null; remaining: number | null };

function Invalid({ text }: { text: string }) {
  const t = useT();
  return (
    <div className="rounded-xl border bg-card/80 p-8 text-center shadow-xl backdrop-blur">
      <Link2Off className="mx-auto size-8 text-muted-foreground" />
      <h1 className="mt-4 text-lg font-semibold">{t.publicShare.unavailableTitle}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

function Row({ icon: Icon, label, value, secret, children }: { icon: React.ElementType; label: string; value?: string; secret?: boolean; children?: React.ReactNode }) {
  const t = useT();
  const [show, setShow] = useState(!secret);
  return (
    <div className="grid gap-1 py-3">
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</span>
      {children ?? (
        <div className="flex items-center gap-1.5">
          <span className={`min-w-0 flex-1 break-all ${secret ? "font-mono text-[15px]" : "text-[15px]"}`}>{show ? value : "•".repeat(Math.min(16, value?.length ?? 8))}</span>
          {secret ? (
            <button onClick={() => setShow((s) => !s)} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-accent" aria-label={show ? t.common.hide : t.common.show}>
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
  const t = useT();
  const locale = useLocale();
  const P = t.publicShare;
  const [fragment, setFragment] = useState<string | null>(null);
  const [cipher, setCipher] = useState<{ ciphertext: string; passSalt: string | null; remainingViews: number | null; expiresAt: string | null } | null>(null);
  const [data, setData] = useState<SharePayload | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the key from the URL fragment (only available in the browser)
    setFragment(window.location.hash.slice(1) || "");
  }, []);

  const tryDecrypt = async (c: NonNullable<typeof cipher>) => {
    try {
      const d = await decryptShare(c.ciphertext, fragment!, passphrase || undefined, c.passSalt || undefined);
      setData(d);
      // Remove the key from the address bar
      window.history.replaceState(null, "", window.location.pathname);
    } catch {
      setError(c.passSalt ? P.wrongPassphrase : P.decryptFailed);
    }
  };

  const reveal = async () => {
    setBusy(true);
    setError("");
    try {
      // Fetch the ciphertext only ONCE (counts as a view), passphrase attempts afterwards happen locally
      let c = cipher;
      if (!c) {
        const r = await fetch("/api/share/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }) });
        if (r.status === 429) throw new Error(P.tooManyAttempts);
        if (!r.ok) throw new Error(P.goneShort);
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

  if (!valid && !data) return <Invalid text={P.goneLong} />;
  if (fragment === "") return <Invalid text={P.incomplete} />;

  if (!data)
    return (
      <div className="rounded-xl border bg-card/80 p-6 shadow-xl backdrop-blur">
        <div className="mb-1 grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><LockKeyhole className="size-5" /></div>
        <h1 className="mt-3 text-lg font-semibold">{P.heading}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {remaining === 1 ? P.onceOnly : remaining ? P.remaining(remaining) : ""}
          {expiresAt ? P.validUntil(formatDate(locale, expiresAt, true)) : ""}
        </p>
        <div className="mt-5 grid gap-3">
          {hasPassphrase ? (
            <Input type="password" placeholder={P.passphrase} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoFocus aria-label={P.passphrase} />
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button onClick={reveal} disabled={busy || fragment === null || (hasPassphrase && !passphrase)} size="lg">
            {busy ? <Loader2 className="animate-spin" /> : <Eye />}{P.reveal}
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
          <Row icon={Globe} label={P.loginPage}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-[15px] text-primary hover:underline">{hostname(url)} ↗</a>
          </Row>
        ) : null}
        {data.email ? <Row icon={AtSign} label={P.email} value={data.email} /> : null}
        {data.username ? <Row icon={User} label={P.username} value={data.username} /> : null}
        {data.password ? <Row icon={KeyRound} label={P.password} value={data.password} secret /> : null}
        {data.totp ? <Row icon={ShieldCheck} label={P.totp}><TotpCode secret={data.totp} /></Row> : null}
        {data.note ? <Row icon={StickyNote} label={P.note}><p className="text-sm whitespace-pre-wrap">{data.note}</p></Row> : null}
      </div>
      <p className="mt-4 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
        {cipher?.remainingViews === 0
          ? P.usedUp
          : P.closeWhenDone}
      </p>
    </div>
  );
}
