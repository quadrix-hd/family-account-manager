import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import {
  ArrowLeft, ArrowRight, Check, CircleCheck, DatabaseZap, FolderPlus, KeyRound, Loader2, LockKeyhole, Plus, ShieldCheck, Smartphone, Sparkles, Square,
  UserPlus, EyeOff, ServerCog, RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { LanguageSwitcher } from "@/components/language-switcher";
import { StrengthBar } from "@/components/vault/vault-dialogs";
import {
  MigrationFields, MigrationResultView, emptyMigration, migrationRequest, validateMigration, type MigrationResult, type MigrationValue,
} from "@/components/migration-form";
import { api } from "@/lib/api";
import type { User } from "@/lib/api-types";
import { errorMessage, fieldErrors, isApiError } from "@/lib/errors";
import { useLocale, useT } from "@/lib/i18n/client";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/config";
import { useSession } from "@/lib/session";
import { useTitle } from "@/lib/use-title";
import { cn } from "@/lib/utils";

const STEPS = ["welcome", "data", "admin", "instance", "done"] as const;
type Step = 0 | 1 | 2 | 3 | 4;
type DataMode = "empty" | "defaults" | "migrate";
type Errs = Record<string, string[] | undefined>;

const USERNAME_RE = /^[A-Za-z0-9._-]{2,64}$/;
const MIN_PASSWORD = 12;

function Steps({ step }: { step: Step }) {
  const t = useT();
  return (
    <ol className="mb-6 flex items-center gap-2" aria-label={t.setup.stepOf(step + 1, STEPS.length)}>
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2" aria-current={i === step ? "step" : undefined}>
          <span
            className={cn(
              "grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold transition-colors",
              i < step && "border-primary bg-primary text-primary-foreground",
              i === step && "border-primary text-primary",
              i > step && "text-muted-foreground",
            )}
          >
            {i < step ? <Check className="size-3.5" /> : i + 1}
          </span>
          <span className={cn("hidden truncate text-xs sm:block", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>{t.setup.steps[s]}</span>
          {i < STEPS.length - 1 ? <span className={cn("h-px flex-1", i < step ? "bg-primary/60" : "bg-border")} /> : null}
        </li>
      ))}
    </ol>
  );
}

function Option({ active, onClick, icon: Icon, title, body }: { active: boolean; onClick: () => void; icon: React.ElementType; title: string; body: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg border bg-background/40 p-3 text-left transition hover:border-primary/30 hover:bg-accent/40",
        active && "border-primary bg-primary/5 ring-1 ring-primary/30",
      )}
    >
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground", active && "bg-primary/10 text-primary")}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-muted-foreground">{body}</span>
      </span>
      <span className={cn("mt-1 grid size-4 shrink-0 place-items-center rounded-full border", active && "border-primary bg-primary text-primary-foreground")}>
        {active ? <Check className="size-3" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

function NextStep({ icon: Icon, title, body, onClick }: { icon: React.ElementType; title: string; body: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-center gap-3 rounded-lg border bg-background/40 p-3 text-left transition hover:border-primary/30 hover:bg-accent/50"
    >
      <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{body}</span>
      </span>
      <ArrowRight className="size-4 -translate-x-1 text-muted-foreground opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
    </button>
  );
}

export default function SetupPage() {
  const t = useT();
  const s = t.setup;
  useTitle(s.metaTitle);
  const locale = useLocale();
  const navigate = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { config, setUser, reload } = useSession();
  // Decided once: if setup was already done when the page opened, leave. Afterwards the wizard stays until "done".
  const [needed] = useState(() => !!config?.setupRequired);

  const [step, setStep] = useState<Step>(0);
  // Token from the link printed by install.sh / the server log: preferably in the fragment
  // (#token=…, never sent to the server or a proxy log), `?token=` is still accepted.
  const [urlToken] = useState(() => (new URLSearchParams(window.location.hash.slice(1)).get("token") ?? sp.get("token") ?? "").trim());
  const tokenFromUrl = urlToken !== "";
  const [token, setToken] = useState(urlToken);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [appName, setAppName] = useState(() => (config?.appName && config.appName !== "Family Accounts" ? config.appName : s.instance.appNameDefault));
  const [publicUrl, setPublicUrl] = useState(() => window.location.origin);
  const [defaultLocale, setDefaultLocale] = useState<string | null>(null); // null = follow the chosen UI language
  const [mode, setMode] = useState<DataMode>("defaults");
  const [mig, setMig] = useState<MigrationValue>(() => emptyMigration(locale));
  const [errs, setErrs] = useState<Errs>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [user, setCreatedUser] = useState<User | null>(null);
  const [migResult, setMigResult] = useState<MigrationResult | null>(null);

  // Remove the token from the address bar (history, screenshots) once it has been read.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    if (sp.has("token")) {
      sp.delete("token");
      setSp(sp, { replace: true });
    }
  }, [sp, setSp]);

  if (!needed) return <Navigate to="/" replace />;

  const effLocale = defaultLocale ?? locale;
  const go = (n: Step) => {
    setErrs({});
    setError(null);
    setStep(n);
    window.scrollTo({ top: 0 });
  };

  const validateAdmin = (): Errs => {
    const e: Errs = {};
    if (!USERNAME_RE.test(username.trim())) e.username = [s.admin.usernameInvalid];
    if (password.length < MIN_PASSWORD) e.password = [t.errors.passwordTooShort(MIN_PASSWORD)];
    else if (password !== repeat) e.repeat = [t.errors.passwordMismatch];
    return e;
  };
  const validateInstance = (): Errs => {
    const e: Errs = {};
    if (!appName.trim()) e.appName = [t.errors.fields.required];
    else if (appName.trim().length > 100) e.appName = [t.errors.fields.too_long];
    if (publicUrl.trim() && !/^https?:\/\/[^\s/]+/i.test(publicUrl.trim())) e.publicUrl = [t.errors.fields.invalid_url];
    return e;
  };

  const next = () => {
    if (step === 0) {
      if (!token.trim()) return setErrs({ token: [t.errors.fields.required] });
      return go(1);
    }
    if (step === 1) {
      if (mode === "migrate") {
        const v = validateMigration(mig);
        if (Object.keys(v).length) return setErrs(Object.fromEntries(Object.entries(v).map(([k, c]) => [k, [t.errors.fields[c]]])));
      }
      // Account already created and the migration failed before → retry it from here
      if (user) return void finish();
      return go(2);
    }
    if (step === 2) {
      const e = validateAdmin();
      if (Object.keys(e).length) return setErrs(e);
      return go(3);
    }
    if (step === 3) {
      const e = validateInstance();
      if (Object.keys(e).length) return setErrs(e);
      return void finish();
    }
  };

  /** Runs the migration (authenticated – the setup call has logged us in). */
  const migrate = async (): Promise<boolean> => {
    try {
      setMigResult(await api.migrateBaserow(migrationRequest(mig)));
      return true;
    } catch (x) {
      go(1);
      setErrs(fieldErrors(t, x) ?? {});
      setError(`${errorMessage(t, x)} ${s.data.setupDoneMigrationFailed}`);
      return false;
    }
  };

  const finish = async () => {
    setError(null);
    setErrs({});
    setBusy(true);
    try {
      if (!user) {
        try {
          const r = await api.setup({
            token: token.trim(),
            username: username.trim(),
            password,
            appName: appName.trim(),
            publicUrl: publicUrl.trim().replace(/\/+$/, ""),
            defaultLocale: effLocale,
            seedCategories: mode === "defaults",
            locale,
          });
          setCreatedUser(r.user);
          setUser(r.user);
          setPassword("");
          setRepeat("");
        } catch (x) {
          const msg = errorMessage(t, x);
          if (isApiError(x, "invalid_setup_token")) {
            go(0);
            setErrs({ token: [msg] });
          } else if (isApiError(x, "setup_done")) {
            await reload();
            navigate("/login", { replace: true });
          } else if (isApiError(x, "validation")) {
            const f = fieldErrors(t, x) ?? {};
            if (f.username || f.password) go(2);
            else if (f.appName || f.publicUrl || f.defaultLocale) go(3);
            else if (f.token) go(0);
            setErrs(f);
            setError(msg);
          } else setError(msg);
          return;
        }
      }
      if (mode === "migrate" && !migResult && !(await migrate())) return;
      await reload();
      go(4);
    } finally {
      setBusy(false);
    }
  };

  const skipMigration = async () => {
    await reload();
    go(4);
  };

  const errorBox = error ? (
    <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
  ) : null;

  const footer = (primary: React.ReactNode, backTo?: Step) => (
    <div className="mt-6 flex items-center justify-between gap-2 border-t pt-4">
      {backTo !== undefined && !user ? (
        <Button type="button" variant="ghost" onClick={() => go(backTo)}><ArrowLeft />{s.back}</Button>
      ) : <span />}
      {primary}
    </div>
  );

  return (
    <div className="relative min-h-dvh overflow-clip px-4 py-10 sm:py-16">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-70" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full bg-primary/15 blur-[120px]" />
      <LanguageSwitcher className="absolute top-4 right-4 z-10" />
      <div className="relative mx-auto w-full max-w-xl animate-slide-up">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-primary to-[oklch(0.6_0.2_310)] text-white shadow-lg shadow-primary/30">
            <ShieldCheck className="size-6" />
          </span>
          <p className="mt-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">{s.stepOf(step + 1, STEPS.length)}</p>
        </div>

        <div className="rounded-xl border bg-card/80 p-6 shadow-xl shadow-black/5 backdrop-blur sm:p-8">
          <Steps step={step} />

          {step === 0 ? (
            <form onSubmit={(e) => { e.preventDefault(); next(); }}>
              <h1 className="text-xl font-semibold tracking-tight">{s.welcome.title}</h1>
              <p className="mt-2 text-sm text-muted-foreground">{s.welcome.body}</p>
              <ul className="mt-5 grid gap-2.5 text-sm">
                {[
                  { icon: LockKeyhole, text: s.welcome.points.encrypted },
                  { icon: KeyRound, text: s.welcome.points.vault },
                  { icon: EyeOff, text: s.welcome.points.private },
                ].map((p) => (
                  <li key={p.text} className="flex items-start gap-3">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><p.icon className="size-3.5" /></span>
                    <span className="pt-1 text-muted-foreground">{p.text}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-6 grid gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13px] font-medium">{s.welcome.language}</span>
                  <LanguageSwitcher variant="full" />
                </div>
                {tokenFromUrl && !errs.token ? (
                  <p className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 px-3 py-2 text-sm text-success">
                    <CircleCheck className="size-4" />{s.welcome.tokenFound}
                  </p>
                ) : (
                  <div className="grid gap-3">
                    {!tokenFromUrl ? (
                      <div className="rounded-lg border bg-background/40 p-3 text-xs text-muted-foreground">
                        <p className="flex items-center gap-2 font-medium text-foreground"><ServerCog className="size-3.5" />{s.welcome.tokenMissing}</p>
                        <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-2 font-mono text-[11.5px]">docker compose logs fam | grep -i setup</pre>
                        <p className="my-1 text-center">{s.welcome.tokenOr}</p>
                        <pre className="overflow-x-auto rounded-md bg-muted p-2 font-mono text-[11.5px]">cat data/setup-token</pre>
                      </div>
                    ) : null}
                    <Field label={s.welcome.token} htmlFor="setup-token" hint={s.welcome.tokenHint} error={errs.token}>
                      <Input id="setup-token" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} className="font-mono" autoFocus={!tokenFromUrl} />
                    </Field>
                  </div>
                )}
              </div>
              {footer(<Button type="submit">{s.welcome.start}<ArrowRight /></Button>)}
            </form>
          ) : null}

          {step === 1 ? (
            <form onSubmit={(e) => { e.preventDefault(); next(); }}>
              <h1 className="text-xl font-semibold tracking-tight">{s.data.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{s.data.description}</p>
              <div role="radiogroup" className="mt-6 grid gap-2">
                <Option active={mode === "defaults"} onClick={() => !user && setMode("defaults")} icon={FolderPlus} title={s.data.options.defaults.title} body={s.data.options.defaults.body} />
                <Option active={mode === "empty"} onClick={() => !user && setMode("empty")} icon={Square} title={s.data.options.empty.title} body={s.data.options.empty.body} />
                <Option active={mode === "migrate"} onClick={() => !user && setMode("migrate")} icon={DatabaseZap} title={s.data.options.migrate.title} body={s.data.options.migrate.body} />
              </div>
              {mode === "migrate" ? (
                <div className="mt-5 grid gap-3 rounded-lg border bg-background/40 p-4">
                  <p className="text-xs text-muted-foreground">{t.settings.migration.description}</p>
                  <MigrationFields value={mig} onChange={setMig} errors={errs} disabled={busy} />
                </div>
              ) : null}
              {error ? <div className="mt-4">{errorBox}</div> : null}
              {footer(
                <div className="flex flex-wrap justify-end gap-2">
                  {user && mode === "migrate" ? (
                    <Button type="button" variant="ghost" onClick={() => void skipMigration()} disabled={busy}>{s.data.skipMigration}</Button>
                  ) : null}
                  {user ? (
                    <Button type="submit" disabled={busy}>
                      {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                      {busy ? t.settings.migration.running : s.data.retryMigration}
                    </Button>
                  ) : (
                    <Button type="submit">{s.next}<ArrowRight /></Button>
                  )}
                </div>,
                0,
              )}
            </form>
          ) : null}

          {step === 2 ? (
            <form onSubmit={(e) => { e.preventDefault(); next(); }}>
              <h1 className="text-xl font-semibold tracking-tight">{s.admin.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{s.admin.description}</p>
              <div className="mt-6 grid gap-4">
                <Field label={s.admin.username} htmlFor="setup-user" hint={s.admin.usernameHint} error={errs.username}>
                  <Input id="setup-user" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={64} required autoFocus />
                </Field>
                <Field label={s.admin.password} htmlFor="setup-pw" hint={s.admin.passwordHint} error={errs.password}>
                  <Input id="setup-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={MIN_PASSWORD} />
                </Field>
                <StrengthBar pw={password} />
                <Field label={s.admin.repeat} htmlFor="setup-pw2" error={errs.repeat}>
                  <Input id="setup-pw2" type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" required />
                </Field>
                <p className="text-xs text-muted-foreground">{s.admin.tip}</p>
              </div>
              {footer(<Button type="submit">{s.next}<ArrowRight /></Button>, 1)}
            </form>
          ) : null}

          {step === 3 ? (
            <form onSubmit={(e) => { e.preventDefault(); next(); }}>
              <h1 className="text-xl font-semibold tracking-tight">{s.instance.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{s.instance.description}</p>
              <div className="mt-6 grid gap-4">
                <Field label={s.instance.appName} htmlFor="setup-app" error={errs.appName}>
                  <Input id="setup-app" value={appName} onChange={(e) => setAppName(e.target.value)} maxLength={100} required autoFocus />
                </Field>
                <Field label={s.instance.publicUrl} htmlFor="setup-url" hint={s.instance.publicUrlHint} error={errs.publicUrl}>
                  <Input id="setup-url" value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} inputMode="url" spellCheck={false} placeholder="https://accounts.example.com" />
                </Field>
                <Field label={s.instance.defaultLocale} htmlFor="setup-locale" hint={s.instance.defaultLocaleHint} error={errs.defaultLocale}>
                  <NativeSelect id="setup-locale" value={effLocale} onChange={(e) => setDefaultLocale(e.target.value)}>
                    <option value="">{s.instance.browserLanguage}</option>
                    {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
                  </NativeSelect>
                </Field>
              </div>
              {error ? <div className="mt-4">{errorBox}</div> : null}
              {footer(
                <Button type="submit" disabled={busy}>
                  {busy ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  {busy ? (mode === "migrate" ? t.settings.migration.running : s.data.finishing) : s.data.finish}
                </Button>,
                2,
              )}
            </form>
          ) : null}

          {step === 4 ? (
            <div>
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-success/10 text-success"><CircleCheck className="size-5" /></span>
                <h1 className="text-xl font-semibold tracking-tight">{s.done.title}</h1>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{s.done.body(user?.username ?? username)}</p>
              {migResult ? <div className="mt-4"><MigrationResultView r={migResult} /></div> : null}
              <div className="mt-5 grid gap-2">
                {migResult?.vault ? (
                  <NextStep icon={LockKeyhole} title={s.done.vaultMigrated.title} body={s.done.vaultMigrated.body} onClick={() => navigate("/settings?tab=vault")} />
                ) : (
                  <NextStep icon={LockKeyhole} title={s.done.vault.title} body={s.done.vault.body} onClick={() => navigate("/settings?tab=vault")} />
                )}
                {!migResult ? (
                  <>
                    <NextStep icon={UserPlus} title={s.done.person.title} body={s.done.person.body} onClick={() => navigate("/people?new=1")} />
                    <NextStep icon={Plus} title={s.done.account.title} body={s.done.account.body} onClick={() => navigate("/accounts/new")} />
                  </>
                ) : null}
                <NextStep icon={Smartphone} title={s.done.security.title} body={s.done.security.body} onClick={() => navigate("/settings?tab=security")} />
              </div>
              <div className="mt-6 flex justify-end border-t pt-4">
                <Button onClick={() => navigate("/", { replace: true })}>{s.done.open}<ArrowRight /></Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
