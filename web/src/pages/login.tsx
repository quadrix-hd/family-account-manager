import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Loader2, LogIn, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { LanguageSwitcher } from "@/components/language-switcher";
import { api } from "@/lib/api";
import { errorMessage, isApiError } from "@/lib/errors";
import { useT } from "@/lib/i18n/client";
import { useSession } from "@/lib/session";
import { useTitle } from "@/lib/use-title";

/** Only same-origin paths are allowed as redirect target (no open redirects). */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || raw.startsWith("/login")) return "/";
  return raw;
}

export default function LoginPage() {
  const t = useT();
  useTitle(t.auth.title);
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const { config, user, setUser, reload } = useSession();
  const next = safeNext(sp.get("next"));

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (config?.setupRequired) return <Navigate to="/setup" replace />;
  if (user) return <Navigate to={next} replace />;

  const finish = async (u: Parameters<typeof setUser>[0]) => {
    setUser(u);
    await reload(); // config incl. keyWarning (only sent to authenticated users)
    navigate(next, { replace: true });
  };

  const onPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const r = await api.login(username.trim(), password);
      if (r.totpRequired && r.challenge) {
        setChallenge(r.challenge);
        setPassword("");
        setCode("");
      } else if (r.user) await finish(r.user);
    } catch (x) {
      setError(errorMessage(t, x));
      setPassword("");
    } finally {
      setPending(false);
    }
  };

  const onCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge) return;
    const c = recovery ? code.trim() : code.replace(/\s+/g, "");
    if (!recovery && !/^\d{6}$/.test(c)) {
      setError(t.errors.codeFormat);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const r = await api.loginTotp(challenge, c);
      await finish(r.user);
    } catch (x) {
      // challenge expired / used up → start over
      if (isApiError(x, "unauthorized", "bad_request")) {
        setChallenge(null);
        setError(t.auth.totp.expired);
      } else setError(errorMessage(t, x));
      setCode("");
    } finally {
      setPending(false);
    }
  };

  const back = () => {
    setChallenge(null);
    setRecovery(false);
    setCode("");
    setError(null);
  };

  const errorBox = error ? (
    <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {error}
    </p>
  ) : null;

  return (
    <div className="relative grid min-h-dvh place-items-center overflow-clip px-4">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" />
      <LanguageSwitcher className="absolute top-4 right-4 z-10" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />
      <div className="relative w-full max-w-sm animate-slide-up">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.6_0.2_310)] text-white shadow-lg shadow-primary/30">
            {challenge ? <Smartphone className="size-6" /> : <ShieldCheck className="size-6" />}
          </span>
          <h1 className="mt-5 text-xl font-semibold tracking-tight">{challenge ? t.auth.totp.title : config?.appName || "Family Accounts"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {challenge ? (recovery ? t.auth.totp.recoverySubtitle : t.auth.totp.subtitle) : t.auth.subtitle}
          </p>
        </div>
        <div className="rounded-xl border bg-card/80 p-6 shadow-xl shadow-black/5 backdrop-blur">
          {!challenge ? (
            <form onSubmit={onPassword} className="grid gap-4">
              <Field label={t.auth.username} htmlFor="username">
                <Input id="username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
              </Field>
              <Field label={t.auth.password} htmlFor="password">
                <Input id="password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
              {errorBox}
              <Button type="submit" disabled={pending} className="mt-1 w-full">
                {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
                {t.auth.submit}
              </Button>
            </form>
          ) : (
            <form onSubmit={onCode} className="grid gap-4">
              <Field label={recovery ? t.auth.totp.recoveryCode : t.auth.totp.code} htmlFor="code">
                <Input
                  id="code"
                  key={recovery ? "rc" : "totp"}
                  name="code"
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode={recovery ? "text" : "numeric"}
                  pattern={recovery ? undefined : "[0-9 ]*"}
                  maxLength={recovery ? 64 : 7}
                  placeholder={recovery ? "xxxxx-xxxxx" : "123456"}
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={recovery ? "font-mono" : "text-center font-mono text-lg tracking-[0.4em]"}
                />
              </Field>
              {errorBox}
              <Button type="submit" disabled={pending} className="mt-1 w-full">
                {pending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                {t.auth.totp.verify}
              </Button>
              <div className="grid gap-1.5 text-center text-xs">
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() => {
                    setRecovery((r) => !r);
                    setCode("");
                    setError(null);
                  }}
                >
                  {recovery ? t.auth.totp.useApp : t.auth.totp.useRecovery}
                </button>
                <button type="button" className="inline-flex items-center justify-center gap-1 text-muted-foreground hover:text-foreground" onClick={back}>
                  <ArrowLeft className="size-3" />
                  {t.auth.totp.back}
                </button>
              </div>
            </form>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">{t.auth.footer}</p>
        <p className="mt-2 text-center text-[11px] text-muted-foreground/70">
          {t.auth.lockoutHint}
          <code className="font-mono">docker compose exec fam fam reset-password &lt;user&gt;</code>
        </p>
      </div>
    </div>
  );
}
