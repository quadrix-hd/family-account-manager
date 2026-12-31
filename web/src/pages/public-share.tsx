import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { AtSign, Eye, EyeOff, Globe, KeyRound, Link2Off, Loader2, LockKeyhole, MessageSquare, ShieldCheck, StickyNote, User } from "lucide-react";
import { decryptShare, type SharePayload } from "@/lib/crypto/vault";
import { parseShareSlug } from "@/lib/domain/share";
import { api } from "@/lib/api";
import { errorMessage, isApiError } from "@/lib/errors";
import { useSession } from "@/lib/session";
import { useTitle } from "@/lib/use-title";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CopyButton } from "@/components/copy-button";
import { TotpCode } from "@/components/vault/totp-code";
import { hostname, safeHref } from "@/lib/utils";
import { formatDate } from "@/lib/i18n/format";
import { I18nProvider, useLocale, useT } from "@/lib/i18n/client";

type ViewProps = { id: number; token: string; hasPassphrase: boolean; expiresAt: string | null; remaining: number | null };
type State =
  | { kind: "loading" }
  | { kind: "invalid"; text: "goneLong" | "tooManyAttempts" }
  | ({ kind: "active" } & ViewProps);

/**
 * PUBLIC page /s/:slug (no login). Loading only checks WHETHER the link is valid – without counting
 * a view. Only clicking "Show" fetches the ciphertext (POST /api/public/share/{id}/open).
 * The language follows the visitor's browser (not the installation default).
 */
export default function PublicSharePage() {
  return (
    <I18nProvider>
      <PublicShare />
    </I18nProvider>
  );
}

function PublicShare() {
  const t = useT();
  const P = t.publicShare;
  useTitle(P.metaTitle);
  const { config } = useSession();
  const { slug = "" } = useParams();
  const parsed = parseShareSlug(slug);
  const [state, setState] = useState<State>(() => (parsed ? { kind: "loading" } : { kind: "invalid", text: "goneLong" }));
  const id = parsed?.id;
  const token = parsed?.token;

  useEffect(() => {
    if (id === undefined || token === undefined) return;
    let alive = true;
    api.publicShare(id, token).then(
      (r) => {
        if (!alive) return;
        setState(
          r.status === "active"
            ? { kind: "active", id, token, hasPassphrase: r.hasPassphrase, expiresAt: r.expiresAt, remaining: r.remainingViews }
            : { kind: "invalid", text: "goneLong" },
        );
      },
      (e) => alive && setState({ kind: "invalid", text: isApiError(e, "rate_limited") ? "tooManyAttempts" : "goneLong" }),
    );
    return () => {
      alive = false;
    };
  }, [id, token]);

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-clip px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-60" />
      <div className="pointer-events-none absolute -top-48 left-1/2 h-[420px] w-[680px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />
      <div className="relative w-full max-w-md animate-slide-up">
        <div className="mb-6 flex items-center justify-center gap-2.5 text-sm text-muted-foreground">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-primary to-[oklch(0.6_0.2_310)] text-white">
            <ShieldCheck className="size-4" />
          </span>
          {config?.appName || "Family Accounts"}
        </div>
        {state.kind === "loading" ? (
          <div className="grid place-items-center rounded-xl border bg-card/80 p-8 shadow-xl backdrop-blur">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : state.kind === "invalid" ? (
          <Invalid text={P[state.text]} />
        ) : (
          <ShareView {...state} />
        )}
        <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
          {P.footer}
        </p>
      </div>
    </div>
  );
}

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

function ShareView({ id, token, hasPassphrase, expiresAt, remaining }: ViewProps) {
  const t = useT();
  const locale = useLocale();
  const P = t.publicShare;
  // The key lives only in the URL fragment – it is never sent to the server
  const [fragment] = useState<string>(() => window.location.hash.slice(1));
  const [cipher, setCipher] = useState<{ ciphertext: string; passSalt: string; remainingViews: number | null } | null>(null);
  const [data, setData] = useState<SharePayload | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const tryDecrypt = async (c: NonNullable<typeof cipher>) => {
    try {
      const d = await decryptShare(c.ciphertext, fragment, passphrase || undefined, c.passSalt || undefined);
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
        try {
          c = await api.openPublicShare(id, token);
        } catch (e) {
          if (isApiError(e, "rate_limited")) throw new Error(P.tooManyAttempts, { cause: e });
          if (isApiError(e, "share_gone", "not_found")) throw new Error(P.goneShort, { cause: e });
          throw new Error(errorMessage(t, e), { cause: e });
        }
        setCipher(c);
      }
      await tryDecrypt(c);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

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
            <Input type="password" autoComplete="off" placeholder={P.passphrase} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoFocus aria-label={P.passphrase} />
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button onClick={reveal} disabled={busy || (hasPassphrase && !passphrase)} size="lg">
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
