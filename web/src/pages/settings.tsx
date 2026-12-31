import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Tabs } from "radix-ui";
import { toast } from "sonner";
import qrcode from "qrcode-generator";
import {
  Building, Copy, DatabaseBackup, DatabaseZap, Download, Info, KeyRound, Languages, ListChecks, Loader2, Lock, LockKeyhole, LockOpen, LogOut,
  MonitorSmartphone, Palette, RefreshCw, RotateCcw, ScrollText, ShieldCheck, ShieldPlus, Smartphone, Upload,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { ThemeSwitcher } from "@/components/theme";
import { LanguageSwitcher } from "@/components/language-switcher";
import { useVault } from "@/components/vault/vault-provider";
import { RecoveryKeyBox, StrengthBar, passwordStrength } from "@/components/vault/vault-dialogs";
import {
  MigrationFields, MigrationResultView, emptyMigration, migrationRequest, validateMigration, type MigrationResult, type MigrationValue,
} from "@/components/migration-form";
import { api, type AuditEvent, type SessionInfo } from "@/lib/api";
import type { Settings } from "@/lib/api-types";
import { useData } from "@/lib/data";
import { ISSUE_KEYS, issueLabel } from "@/lib/domain/completeness";
import { errorMessage, fieldErrors, reauthMessage } from "@/lib/errors";
import { useLocale, useT } from "@/lib/i18n/client";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/config";
import { formatDate, relativeTime } from "@/lib/i18n/format";
import { useSession } from "@/lib/session";
import { useTitle } from "@/lib/use-title";
import { cn } from "@/lib/utils";

const TABS = ["general", "security", "vault", "language", "backup", "migration", "audit"] as const;
type Tab = (typeof TABS)[number];
const TAB_ICONS: Record<Tab, React.ElementType> = {
  general: Building, security: ShieldCheck, vault: LockKeyhole, language: Languages, backup: DatabaseBackup, migration: DatabaseZap, audit: ScrollText,
};
const AUTO_LOCK = [1, 5, 15, 30, 60];
const MIN_PASSWORD = 12;
type Errs = Record<string, string[] | undefined>;

function CardTitleIcon({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) {
  return <CardTitle className="flex items-center gap-2"><Icon className="size-4 text-primary" />{children}</CardTitle>;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------- General
function GeneralTab() {
  const { settings } = useData();
  if (!settings) return null;
  return <GeneralForm initial={settings} />;
}

function GeneralForm({ initial }: { initial: Settings }) {
  const t = useT();
  const g = t.settings.general;
  const { refresh } = useData();
  const { reload } = useSession();
  const [s, setS] = useState<Settings>(initial);
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Errs>({});
  const set = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }));
  const toggleCheck = (k: string, on: boolean) =>
    set({ completenessIgnore: on ? s.completenessIgnore.filter((x) => x !== k) : [...new Set([...s.completenessIgnore, k])] });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Errs = {};
    if (!s.appName.trim()) local.appName = [t.errors.fields.required];
    if (s.publicUrl.trim() && !/^https?:\/\/[^\s/]+/i.test(s.publicUrl.trim())) local.publicUrl = [t.errors.fields.invalid_url];
    setErrs(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api.saveSettings({ ...s, appName: s.appName.trim(), publicUrl: s.publicUrl.trim().replace(/\/+$/, "") });
      toast.success(g.saved);
      await Promise.all([refresh(), reload()]);
    } catch (x) {
      setErrs(fieldErrors(t, x) ?? {});
      toast.error(errorMessage(t, x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="grid gap-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitleIcon icon={Building}>{g.title}</CardTitleIcon>
            <CardDescription>{g.description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={g.appName} htmlFor="s-app" hint={g.appNameHint} error={errs.appName}>
            <Input id="s-app" value={s.appName} onChange={(e) => set({ appName: e.target.value })} maxLength={100} required />
          </Field>
          <Field label={g.publicUrl} htmlFor="s-url" hint={g.publicUrlHint} error={errs.publicUrl}>
            <Input id="s-url" value={s.publicUrl} onChange={(e) => set({ publicUrl: e.target.value })} inputMode="url" spellCheck={false} placeholder={window.location.origin} />
          </Field>
          <Field label={g.defaultLocale} htmlFor="s-locale" hint={g.defaultLocaleHint} error={errs.defaultLocale}>
            <NativeSelect id="s-locale" value={s.defaultLocale} onChange={(e) => set({ defaultLocale: e.target.value })}>
              <option value="">{g.browserLanguage}</option>
              {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
            </NativeSelect>
          </Field>
          <Field label={g.autoLock} htmlFor="s-lock" error={errs.autoLockMinutes}>
            <NativeSelect id="s-lock" value={s.autoLockMinutes} onChange={(e) => set({ autoLockMinutes: Number(e.target.value) })}>
              {[...new Set([...AUTO_LOCK, s.autoLockMinutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{g.autoLockOption(m)}</option>)}
            </NativeSelect>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitleIcon icon={ListChecks}>{g.completenessTitle}</CardTitleIcon>
            <CardDescription>{g.completenessDescription}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          {ISSUE_KEYS.map((k) => {
            const on = !s.completenessIgnore.includes(k);
            return (
              <label key={k} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border bg-background/40 px-3 py-2 text-sm">
                <span className="flex items-center gap-3">
                  <Checkbox checked={on} onCheckedChange={(c) => toggleCheck(k, c === true)} />
                  {issueLabel(t, k)}
                </span>
                {on ? <Badge tone="success">{g.on}</Badge> : <Badge tone="muted">{g.off}</Badge>}
              </label>
            );
          })}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : null}{t.common.save}</Button>
      </div>
    </form>
  );
}

// --------------------------------------------------------------- Security
function PasswordCard() {
  const t = useT();
  const p = t.settings.security.password;
  const { user } = useSession();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Errs>({});
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Errs = {};
    if (next.length < MIN_PASSWORD) local.new = [t.errors.passwordTooShort(MIN_PASSWORD)];
    else if (next !== repeat) local.repeat = [t.errors.passwordMismatch];
    setErrs(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api.changePassword(current, next);
      toast.success(p.changed);
      setCurrent("");
      setNext("");
      setRepeat("");
    } catch (x) {
      setErrs(fieldErrors(t, x) ?? {});
      toast.error(errorMessage(t, x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitleIcon icon={KeyRound}>{p.title}</CardTitleIcon>
          <CardDescription>{p.description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:max-w-md">
          {/* hidden username for password managers */}
          <input type="text" autoComplete="username" className="hidden" readOnly value={user?.username ?? ""} />
          <Field label={p.current} htmlFor="pw-cur" error={errs.current}>
            <Input id="pw-cur" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </Field>
          <Field label={p.new} htmlFor="pw-new" hint={p.newHint} error={errs.new}>
            <Input id="pw-new" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required minLength={MIN_PASSWORD} />
          </Field>
          <StrengthBar pw={next} />
          <Field label={p.repeat} htmlFor="pw-rep" error={errs.repeat}>
            <Input id="pw-rep" type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} autoComplete="new-password" required />
          </Field>
          <div>
            <Button type="submit" disabled={busy || !current || !next}>{busy ? <Loader2 className="animate-spin" /> : null}{p.submit}</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** QR code as plain SVG (no inline script, no canvas, CSP-safe). */
function QrCode({ value, size = 184 }: { value: string; size?: number }) {
  const path = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
    return { d, n: n + 8 };
  }, [value]);
  return (
    <svg viewBox={`0 0 ${path.n} ${path.n}`} width={size} height={size} role="img" aria-label="QR code" className="rounded-lg border bg-white" shapeRendering="crispEdges">
      <path d={path.d} fill="#000" />
    </svg>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useT();
  const tt = t.settings.security.totp;
  const { user, config } = useSession();
  const text = () =>
    [tt.recoveryFileTitle(config?.appName || "Family Accounts", user?.username ?? ""), new Date().toISOString().slice(0, 10), "", ...codes, "", tt.recoveryFileNote, ""].join("\n");
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">{tt.recoveryDescription}</p>
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-primary/30 bg-primary/5 p-4 font-mono text-sm select-all">
        {codes.map((c) => <span key={c} className="tabular text-center">{c}</span>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => downloadBlob(new Blob([text()], { type: "text/plain" }), "fam-recovery-codes.txt")}>
          <Download />{tt.download}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(codes.join("\n"));
              toast.success(tt.copied);
            } catch {
              toast.error(t.shell.copy.failed);
            }
          }}
        >
          <Copy />{tt.copyAll}
        </Button>
      </div>
      <DialogFooter><Button onClick={onDone}>{tt.savedDone}</Button></DialogFooter>
    </div>
  );
}

function TotpCard() {
  const t = useT();
  const tt = t.settings.security.totp;
  const { user, reload } = useSession();
  const [dlg, setDlg] = useState<null | "setup" | "disable">(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setDlg(null);
    setPassword("");
    setCode("");
    setPending(null);
    setCodes(null);
    setError(null);
    void reload();
  };
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (x) {
      setError(errorMessage(t, x));
    } finally {
      setBusy(false);
    }
  };
  const codeOk = /^\d{6}$/.test(code.replace(/\s+/g, ""));
  const errorBox = error ? <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null;
  const codeInput = (
    <Field label={tt.enterCode} htmlFor="totp-code">
      <Input
        id="totp-code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        placeholder="123456"
        className="text-center font-mono text-lg tracking-[0.4em]"
      />
    </Field>
  );

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitleIcon icon={Smartphone}>{tt.title}</CardTitleIcon>
          <CardDescription>{tt.description}</CardDescription>
        </div>
        {user?.totpEnabled ? <Badge tone="success"><ShieldCheck />{tt.enabled}</Badge> : <Badge tone="warning">{tt.disabled}</Badge>}
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        {user?.totpEnabled ? (
          <Button variant="outline" size="sm" onClick={() => setDlg("disable")}>{tt.disable}</Button>
        ) : (
          <>
            <Button size="sm" onClick={() => setDlg("setup")}><ShieldPlus />{tt.enable}</Button>
            <span className="text-xs text-muted-foreground">{tt.recommend}</span>
          </>
        )}
      </CardContent>

      <Dialog open={dlg === "setup"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{codes ? tt.recoveryTitle : tt.setupTitle}</DialogTitle>
            {!codes && !pending ? <DialogDescription>{tt.confirmPassword}</DialogDescription> : null}
          </DialogHeader>
          {codes ? (
            <RecoveryCodes codes={codes} onDone={close} />
          ) : !pending ? (
            <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { setPending(await api.totpSetup(password)); setPassword(""); }); }}>
              <Field label={t.auth.password} htmlFor="totp-pw">
                <Input id="totp-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
              </Field>
              {errorBox}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
                <Button type="submit" disabled={busy || !password}>{busy ? <Loader2 className="animate-spin" /> : null}{tt.continue}</Button>
              </DialogFooter>
            </form>
          ) : (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const r = await api.totpEnable(code.replace(/\s+/g, ""));
                  setCodes(r.recoveryCodes);
                  toast.success(tt.activated);
                });
              }}
            >
              <p className="text-sm text-muted-foreground">{tt.scan}</p>
              <div className="flex justify-center"><QrCode value={pending.otpauthUrl} /></div>
              <div className="grid gap-1 text-xs text-muted-foreground">
                <span>{tt.manualEntry}</span>
                <code className="rounded-md bg-muted px-2 py-1.5 text-center font-mono text-[13px] tracking-wider break-all text-foreground select-all">
                  {pending.secret.replace(/(.{4})/g, "$1 ").trim()}
                </code>
              </div>
              {codeInput}
              {errorBox}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
                <Button type="submit" disabled={busy || !codeOk}>{busy ? <Loader2 className="animate-spin" /> : null}{tt.activate}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "disable"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tt.disableTitle}</DialogTitle>
            <DialogDescription>{tt.disableDescription}</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await api.totpDisable(password, code.replace(/\s+/g, ""));
                toast.success(tt.disabledToast);
                close();
              });
            }}
          >
            <Field label={t.auth.password} htmlFor="totp-dpw">
              <Input id="totp-dpw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus />
            </Field>
            {codeInput}
            {errorBox}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
              <Button type="submit" variant="destructive" disabled={busy || !password || !codeOk}>{busy ? <Loader2 className="animate-spin" /> : null}{tt.disable}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SessionsCard() {
  const t = useT();
  const ts = t.settings.sessions;
  const locale = useLocale();
  const [list, setList] = useState<SessionInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setList((await api.sessions()).sessions);
    } catch (x) {
      toast.error(errorMessage(t, x));
    }
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void load();
  }, [load]);
  const others = list?.filter((s) => !s.current).length ?? 0;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitleIcon icon={MonitorSmartphone}>{ts.title}</CardTitleIcon>
          <CardDescription>{ts.description}</CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || others === 0}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api.revokeOtherSessions();
              toast.success(ts.loggedOut(r.revoked));
              await load();
            } catch (x) {
              toast.error(errorMessage(t, x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <LogOut />{ts.logoutOthers}
        </Button>
      </CardHeader>
      <CardContent className="grid gap-2">
        {!list ? <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" /> : null}
        {list?.map((x) => (
          <div key={x.id} className="flex flex-col gap-0.5 rounded-lg border bg-background/40 px-3 py-2 text-sm sm:flex-row sm:items-center sm:gap-3">
            <span className={cn("font-medium", x.current && "text-primary")}>{x.current ? ts.current : ts.other}</span>
            <span className="truncate text-xs text-muted-foreground sm:flex-1" title={x.userAgent}>{x.userAgent.replace(/\(.*?\)/, "").slice(0, 80) || ts.unknownBrowser}</span>
            <span className="text-xs text-muted-foreground">
              {ts.since(x.ip || "–", relativeTime(locale, x.createdAt))} · {ts.lastSeen(relativeTime(locale, x.lastSeenAt))}
            </span>
            {!x.current ? (
              <Button
                variant="ghost"
                size="sm"
                className="self-start sm:self-auto"
                onClick={async () => {
                  try {
                    await api.revokeSession(x.id);
                    toast.success(ts.revoked);
                    await load();
                  } catch (e) {
                    toast.error(errorMessage(t, e));
                  }
                }}
              >
                {ts.revoke}
              </Button>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------ Vault
function VaultTab() {
  const v = useVault();
  const t = useT();
  const tv = t.settings.vault;
  const locale = useLocale();
  const [dlg, setDlg] = useState<null | "pw" | "rk">(null);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [loginPw, setLoginPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [newRk, setNewRk] = useState("");

  const close = () => {
    setDlg(null);
    setOldPw("");
    setNewPw("");
    setLoginPw("");
    setNewRk("");
  };
  const loginField = (
    <Field label={t.common.reauth.password} hint={t.common.reauth.passwordHint}>
      <Input type="password" value={loginPw} onChange={(e) => setLoginPw(e.target.value)} autoComplete="current-password" />
    </Field>
  );

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitleIcon icon={LockKeyhole}>{tv.title}</CardTitleIcon>
          <CardDescription>{tv.description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {v.status === "loading" ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : v.status === "unlocked" ? <Badge tone="success"><LockOpen />{tv.unlocked}</Badge> : v.status === "locked" ? <Badge tone="neutral"><Lock />{tv.locked}</Badge> : v.status === "uninitialized" ? <Badge tone="warning">{tv.uninitialized}</Badge> : <Badge tone="danger">{t.vault.unreachable}</Badge>}
          {v.meta ? <span className="text-xs text-muted-foreground">{tv.details(formatDate(locale, v.meta.createdAt), v.meta.kdf.m / 1024, v.meta.kdf.t)}</span> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {v.status === "uninitialized" ? (
            <Button onClick={() => void v.ensureUnlocked()}><ShieldPlus />{tv.setUp}</Button>
          ) : v.status === "locked" || v.status === "unlocked" ? (
            <>
              {v.status === "unlocked" ? <Button variant="outline" size="sm" onClick={v.lock}><Lock />{tv.lockNow}</Button> : <Button variant="outline" size="sm" onClick={() => void v.ensureUnlocked()}><LockOpen />{tv.unlock}</Button>}
              <Button variant="outline" size="sm" onClick={() => setDlg("pw")}><KeyRound />{tv.changePassword}</Button>
              <Button variant="outline" size="sm" onClick={() => setDlg("rk")}><RotateCcw />{tv.newRecoveryKey}</Button>
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">{tv.autoLockAfter}</span>
          <NativeSelect value={v.autoLockMinutes} onChange={(e) => v.setAutoLockMinutes(Number(e.target.value))} className="h-8 w-auto text-[13px]" aria-label={tv.autoLockLabel}>
            {[...new Set([...AUTO_LOCK, v.autoLockMinutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{tv.autoLockOption(m)}</option>)}
          </NativeSelect>
        </div>
      </CardContent>

      <Dialog open={dlg === "pw"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{tv.changePassword}</DialogTitle>
            <DialogDescription>{tv.changePasswordDescription}</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await v.changePassword(oldPw, newPw, loginPw);
                toast.success(tv.passwordChanged);
                close();
              } catch (x) {
                toast.error(errorMessage(t, x));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label={tv.currentPassword}><Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></Field>
            <Field label={tv.newPassword}><Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" /></Field>
            <StrengthBar pw={newPw} />
            {loginField}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
              <Button type="submit" disabled={busy || !oldPw || !loginPw || passwordStrength(newPw).score < 2}>{busy ? <Loader2 className="animate-spin" /> : null}{tv.change}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dlg === "rk"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{tv.recoveryTitle}</DialogTitle>
            <DialogDescription>{tv.recoveryDescription}</DialogDescription>
          </DialogHeader>
          {!newRk ? (
            <form
              className="grid gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  setNewRk(await v.regenerateRecovery(oldPw, loginPw));
                  setOldPw("");
                  setLoginPw("");
                } catch (x) {
                  toast.error(errorMessage(t, x));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label={tv.confirmPassword}><Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" /></Field>
              {loginField}
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={close}>{t.common.cancel}</Button>
                <Button type="submit" disabled={busy || !oldPw || !loginPw}>{busy ? <Loader2 className="animate-spin" /> : null}{tv.generate}</Button>
              </DialogFooter>
            </form>
          ) : (
            <>
              <RecoveryKeyBox value={newRk} />
              <DialogFooter><Button onClick={close}>{tv.savedDone}</Button></DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// --------------------------------------------------------------- Language
function LanguageTab() {
  const ts = useT().settings;
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitleIcon icon={Languages}>{ts.language.title}</CardTitleIcon>
            <CardDescription>{ts.language.description}</CardDescription>
          </div>
          <LanguageSwitcher variant="full" />
        </CardHeader>
        <CardContent className="text-xs text-muted-foreground">{ts.language.hint}</CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitleIcon icon={Palette}>{ts.appearance.title}</CardTitleIcon>
            <CardDescription>{ts.appearance.description}</CardDescription>
          </div>
          <ThemeSwitcher />
        </CardHeader>
      </Card>
    </div>
  );
}

// ----------------------------------------------------------------- Backup
function BackupTab() {
  const t = useT();
  const b = t.settings.backup;
  const { refresh } = useData();
  const { reload, user } = useSession();
  const [loginPw, setLoginPw] = useState("");
  const [rLoginPw, setRLoginPw] = useState("");
  const [rCode, setRCode] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [exporting, setExporting] = useState(false);
  const [expErrs, setExpErrs] = useState<Errs>({});
  const [file, setFile] = useState<File | null>(null);
  const [rpass, setRpass] = useState("");
  const [includeUsers, setIncludeUsers] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const doExport = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Errs = {};
    if (pass.length < MIN_PASSWORD) local.passphrase = [t.errors.passwordTooShort(MIN_PASSWORD)];
    else if (pass !== pass2) local.repeat = [t.errors.passwordMismatch];
    setExpErrs(local);
    if (Object.keys(local).length) return;
    setExporting(true);
    try {
      const res = await api.exportBackup(pass, loginPw);
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") ?? "";
      const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
      const name = m?.[1]?.replace(/[^\w.-]/g, "") || `fam-backup-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.fambak`;
      downloadBlob(blob, name);
      toast.success(b.export.done);
      setPass("");
      setPass2("");
      setLoginPw("");
    } catch (x) {
      setExpErrs(fieldErrors(t, x) ?? {});
      toast.error(reauthMessage(t, x));
    } finally {
      setExporting(false);
    }
  };

  const doRestore = async () => {
    if (!file) return;
    setRestoring(true);
    try {
      await api.restoreBackup(file, rpass, includeUsers, rLoginPw, includeUsers && user?.totpEnabled ? rCode : undefined);
      toast.success(b.restore.done);
      setFile(null);
      setRpass("");
      setRLoginPw("");
      setRCode("");
      await Promise.all([refresh(), reload()]);
    } catch (x) {
      toast.error(reauthMessage(t, x));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitleIcon icon={Download}>{b.export.title}</CardTitleIcon>
            <CardDescription>{b.export.description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={doExport} className="grid gap-4 sm:max-w-md">
            <Field label={b.export.passphrase} htmlFor="bk-pass" hint={b.export.passphraseHint} error={expErrs.passphrase}>
              <Input id="bk-pass" type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" />
            </Field>
            <StrengthBar pw={pass} />
            <Field label={b.export.repeat} htmlFor="bk-pass2" error={expErrs.repeat}>
              <Input id="bk-pass2" type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
            </Field>
            <Field label={t.common.reauth.password} htmlFor="bk-login" hint={t.common.reauth.passwordHint}>
              <Input id="bk-login" type="password" value={loginPw} onChange={(e) => setLoginPw(e.target.value)} autoComplete="current-password" />
            </Field>
            <div>
              <Button type="submit" disabled={exporting || !pass || !loginPw}>{exporting ? <Loader2 className="animate-spin" /> : <Download />}{b.export.submit}</Button>
            </div>
          </form>
          <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground"><Info className="size-3.5" />{b.snapshotsHint}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitleIcon icon={Upload}>{b.restore.title}</CardTitleIcon>
            <CardDescription>{b.restore.description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); if (file && rpass && rLoginPw) setConfirm(true); }} className="grid gap-4 sm:max-w-md">
            <Field label={b.restore.file} htmlFor="bk-file">
              <Input id="bk-file" type="file" accept=".fambak,application/octet-stream" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium" />
            </Field>
            <Field label={b.restore.passphrase} htmlFor="bk-rpass">
              <Input id="bk-rpass" type="password" value={rpass} onChange={(e) => setRpass(e.target.value)} autoComplete="off" />
            </Field>
            <label className="flex items-start gap-3 text-sm">
              <Checkbox checked={includeUsers} onCheckedChange={(c) => setIncludeUsers(c === true)} className="mt-0.5" />
              <span>
                {b.restore.includeUsers}
                <span className="block text-xs text-muted-foreground">{b.restore.includeUsersHint}</span>
              </span>
            </label>
            <Field label={t.common.reauth.password} htmlFor="bk-rlogin" hint={t.common.reauth.passwordHint}>
              <Input id="bk-rlogin" type="password" value={rLoginPw} onChange={(e) => setRLoginPw(e.target.value)} autoComplete="current-password" />
            </Field>
            {includeUsers && user?.totpEnabled ? (
              <Field label={t.common.reauth.code} htmlFor="bk-rcode">
                <Input id="bk-rcode" value={rCode} onChange={(e) => setRCode(e.target.value)} autoComplete="one-time-code" inputMode="text" spellCheck={false} />
              </Field>
            ) : null}
            <div>
              <Button type="submit" variant="outline" disabled={restoring || !file || !rpass || !rLoginPw || (includeUsers && !!user?.totpEnabled && !rCode)}>{restoring ? <Loader2 className="animate-spin" /> : <Upload />}{b.restore.submit}</Button>
            </div>
          </form>
          <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={b.restore.confirmTitle} description={b.restore.confirmDescription} confirmLabel={b.restore.submit} onConfirm={doRestore} />
        </CardContent>
      </Card>
    </div>
  );
}

// -------------------------------------------------------------- Migration
function MigrationTab() {
  const t = useT();
  const m = t.settings.migration;
  const locale = useLocale();
  const { data, refresh } = useData();
  const [v, setV] = useState<MigrationValue>(() => emptyMigration(locale));
  const [errs, setErrs] = useState<Errs>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);
  const hasData = !!data?.accounts.length;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local = validateMigration(v);
    const mapped: Errs = Object.fromEntries(Object.entries(local).map(([k, c]) => [k, [t.errors.fields[c]]]));
    setErrs(mapped);
    if (Object.keys(local).length) return;
    setBusy(true);
    setResult(null);
    try {
      setResult(await api.migrateBaserow(migrationRequest(v)));
      toast.success(m.done);
      setV((x) => ({ ...x, token: "", replace: false }));
      await refresh();
    } catch (x) {
      setErrs(fieldErrors(t, x) ?? {});
      toast.error(errorMessage(t, x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitleIcon icon={DatabaseZap}>{m.title}</CardTitleIcon>
          <CardDescription>{m.description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          <MigrationFields value={v} onChange={setV} errors={errs} showReplace={hasData} disabled={busy} />
          {result ? <MigrationResultView r={result} /> : null}
          <div>
            <Button type="submit" disabled={busy || (hasData && !v.replace)}>
              {busy ? <Loader2 className="animate-spin" /> : <DatabaseZap />}
              {busy ? m.running : m.submit}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------ Audit
function AuditTab() {
  const t = useT();
  const a = t.settings.audit;
  const locale = useLocale();
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEvents((await api.audit(300)).events);
    } catch (x) {
      toast.error(errorMessage(t, x));
    } finally {
      setLoading(false);
    }
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void load();
  }, [load]);
  const label = (e: string) => (a.events as Record<string, string>)[e] ?? e;
  const tone = (e: string) => (e.endsWith(".failed") || e.endsWith(".locked") ? "danger" : e.endsWith(".deleted") || e.endsWith(".disabled") || e.endsWith(".restored") ? "warning" : e.endsWith(".success") ? "success" : "neutral");

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitleIcon icon={ScrollText}>{a.title}</CardTitleIcon>
          <CardDescription>{a.description}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn(loading && "animate-spin")} />{a.reload}
        </Button>
      </CardHeader>
      <CardContent>
        {!events ? (
          <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />
        ) : events.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{a.empty}</p>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <div className="max-h-[60vh] overflow-auto scrollbar-thin">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="sticky top-0 border-b bg-card text-left text-[12px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">{a.columns.at}</th>
                    <th className="px-3 py-2 font-medium">{a.columns.event}</th>
                    <th className="px-3 py-2 font-medium">{a.columns.ip}</th>
                    <th className="px-3 py-2 font-medium">{a.columns.detail}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {events.map((e, i) => (
                    <tr key={`${e.at}-${i}`} className="hover:bg-accent/40">
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground tabular" title={relativeTime(locale, e.at)}>{formatDate(locale, e.at, true)}</td>
                      <td className="px-3 py-2"><Badge tone={tone(e.event)}>{label(e.event)}</Badge></td>
                      <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{e.ip || "–"}</td>
                      <td className="max-w-72 truncate px-3 py-2 text-xs text-muted-foreground" title={e.detail}>{e.detail || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ------------------------------------------------------------------- Page
export default function SettingsPage() {
  const t = useT();
  const ts = t.settings;
  useTitle(ts.title);
  const { config } = useSession();
  const [sp, setSp] = useSearchParams();
  const raw = sp.get("tab");
  const tab: Tab = (TABS as readonly string[]).includes(raw ?? "") ? (raw as Tab) : "general";
  const setTab = (v: string) => {
    const n = new URLSearchParams(sp);
    if (v === "general") n.delete("tab");
    else n.set("tab", v);
    setSp(n, { replace: true });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={ts.title} description={ts.description} />
      <Tabs.Root value={tab} onValueChange={setTab}>
        <Tabs.List className="mb-5 flex gap-1 overflow-x-auto rounded-lg border bg-muted/50 p-1 scrollbar-thin" aria-label={ts.title}>
          {TABS.map((k) => {
            const Icon = TAB_ICONS[k];
            return (
              <Tabs.Trigger
                key={k}
                value={k}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium text-muted-foreground transition outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm"
              >
                <Icon className="size-3.5" />
                {ts.tabs[k]}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>
        <Tabs.Content value="general" className="outline-none"><GeneralTab /></Tabs.Content>
        <Tabs.Content value="security" className="grid gap-4 outline-none">
          <PasswordCard />
          <TotpCard />
          <SessionsCard />
        </Tabs.Content>
        <Tabs.Content value="vault" className="outline-none"><VaultTab /></Tabs.Content>
        <Tabs.Content value="language" className="outline-none"><LanguageTab /></Tabs.Content>
        <Tabs.Content value="backup" className="outline-none"><BackupTab /></Tabs.Content>
        <Tabs.Content value="migration" className="outline-none"><MigrationTab /></Tabs.Content>
        <Tabs.Content value="audit" className="outline-none"><AuditTab /></Tabs.Content>
      </Tabs.Root>
      <p className="flex items-center justify-center gap-1.5 pt-6 text-xs text-muted-foreground">
        <Info className="size-3.5" />{ts.footer(config?.version ? `v${config.version.replace(/^v/, "")}` : "v2")}
      </p>
    </div>
  );
}
