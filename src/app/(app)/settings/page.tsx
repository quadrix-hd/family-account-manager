import { CircleCheck, CircleX, Database, ShieldCheck, Palette, ListChecks, Info, TriangleAlert, Languages } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeSwitcher } from "@/components/theme";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SettingsActions } from "./settings-actions";
import { VaultSettings } from "./vault-settings";
import { SessionsActions } from "./sessions";
import { listSessions } from "@/lib/auth/session-store";
import { LockKeyhole, MonitorSmartphone } from "lucide-react";
import { baserow, BaserowError } from "@/lib/baserow/client";
import { features, getFields, getSnapshot, tableId } from "@/lib/baserow/repository";
import { expectedFields, schema, tableName, type TableKey } from "@/lib/baserow/schema";
import { ISSUE_KEYS, issueLabel } from "@/lib/domain/completeness";
import { appConfig, baserowEnv } from "@/lib/env";
import { requireSession } from "@/lib/auth/session";
import { formatDate, relativeTime } from "@/lib/i18n/format";
import { getI18n, getT } from "@/lib/i18n/server";
import type { Messages } from "@/lib/i18n/dictionary";
import pkg from "../../../../package.json";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.settings.title };
}

async function schemaCheck(t: Messages) {
  const out: { key: TableKey; name: string; id: number; missing: string[]; wrongType: string[]; error?: string }[] = [];
  for (const key of Object.keys(schema.tables) as TableKey[]) {
    let id: number;
    try {
      id = tableId(key);
    } catch {
      out.push({ key, name: tableName(key), id: 0, missing: [], wrongType: [], error: t.settings.schema.notConfigured });
      continue;
    }
    try {
      const fields = await getFields(key, true);
      const missing: string[] = [];
      const wrongType: string[] = [];
      for (const e of expectedFields(key)) {
        const f = e.type === "primary" ? fields.find((x) => x.primary) : fields.find((x) => x.name === e.name);
        if (!f || (e.type === "primary" && f.name !== e.name)) {
          if (!e.optional) missing.push(e.name);
        } else if (e.type !== "primary" && f.type !== e.type) wrongType.push(t.settings.schema.wrongTypeDetail(e.name, f.type, e.type));
      }
      out.push({ key, name: tableName(key), id, missing, wrongType });
    } catch (err) {
      out.push({ key, name: tableName(key), id, missing: [], wrongType: [], error: err instanceof BaserowError ? err.userMessageFor(t) : t.errors.generic });
    }
  }
  return out;
}

export default async function SettingsPage() {
  const session = await requireSession();
  const { t, locale } = await getI18n();
  const ts = t.settings;
  const env = baserowEnv();
  const [ping, checks, snap] = await Promise.all([baserow.ping(tableId("accounts"), t), schemaCheck(t), getSnapshot()]);
  const disabled = appConfig.disabledChecks;
  const feats = features();
  const sessions = listSessions();
  const allOk = checks.every((c) => !c.error && !c.missing.length && !c.wrongType.length);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={ts.title} description={ts.description} />
      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><Database className="size-4 text-primary" />{ts.connection.title}</CardTitle>
              <CardDescription>{ts.connection.description}</CardDescription>
            </div>
            {ping.ok ? <Badge tone="success"><CircleCheck />{ts.connection.connected(ping.ms)}</Badge> : <Badge tone="danger"><CircleX />{ts.connection.error}</Badge>}
          </CardHeader>
          <CardContent>
            {!ping.ok ? <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{ping.error}</p> : null}
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">BASEROW_URL</dt><dd className="font-mono text-[13px]">{env.BASEROW_URL}</dd></div>
              <div><dt className="text-xs text-muted-foreground">BASEROW_API_TOKEN</dt><dd className="font-mono text-[13px]">{"•".repeat(12)}{env.BASEROW_API_TOKEN.slice(-4)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{ts.connection.dataLoaded}</dt><dd>{formatDate(locale, new Date(snap.loadedAt).toISOString(), true)} · {ts.connection.cache(appConfig.cacheTtlMs / 1000)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{ts.connection.publicUrl}</dt><dd className="font-mono text-[13px]">{appConfig.publicUrl || ts.connection.publicUrlMissing}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{ts.connection.trustedProxies}</dt><dd>TRUST_PROXY_HOPS = {appConfig.trustProxyHops}</dd></div>
              <div><dt className="text-xs text-muted-foreground">{ts.connection.records}</dt><dd>{ts.connection.recordCounts(snap.accounts.length, snap.persons.length, snap.providers.length, snap.categories.length)}</dd></div>
            </dl>
            <SettingsActions />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><ListChecks className="size-4 text-primary" />{ts.schema.title}</CardTitle>
              <CardDescription>{ts.schema.descriptionBefore}<code className="font-mono">schema/baserow-schema.json</code>{ts.schema.descriptionAfter}</CardDescription>
            </div>
            {allOk ? <Badge tone="success"><CircleCheck />{ts.schema.allOk}</Badge> : <Badge tone="warning"><TriangleAlert />{ts.schema.deviations}</Badge>}
          </CardHeader>
          <CardContent className="grid gap-2">
            {checks.map((c) => (
              <div key={c.key} className="flex flex-col gap-1 rounded-lg border bg-background/40 px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-2 text-sm">
                  {c.error || c.missing.length || c.wrongType.length ? <TriangleAlert className="size-4 text-warning" /> : <CircleCheck className="size-4 text-success" />}
                  <span className="font-medium">{c.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{ts.schema.tableId(c.id)}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {c.error ?? (c.missing.length ? ts.schema.missing(c.missing.join(", ")) : c.wrongType.length ? ts.schema.wrongType(c.wrongType.join(", ")) : ts.schema.complete)}
                </div>
              </div>
            ))}
            {!allOk ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {ts.schema.fixHint} <code className="font-mono">docker compose run --rm dashboard node scripts/setup-baserow.mjs --no-token</code>
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><LockKeyhole className="size-4 text-primary" />{ts.vault.title}</CardTitle>
              <CardDescription>{ts.vault.description}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>{feats.vault ? <VaultSettings /> : <p className="text-sm text-muted-foreground">{ts.vault.notSetUpBefore}<code className="font-mono">--no-token</code>{ts.vault.notSetUpMiddle}<code className="font-mono">BASEROW_SYSTEM_TABLE_ID</code> / <code className="font-mono">BASEROW_SHARES_TABLE_ID</code>{ts.vault.notSetUpAfter}</p>}</CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><MonitorSmartphone className="size-4 text-primary" />{ts.sessions.title}</CardTitle>
              <CardDescription>{ts.sessions.description}</CardDescription>
            </div>
            <SessionsActions others={Math.max(0, sessions.length - 1)} />
          </CardHeader>
          <CardContent className="grid gap-2">
            {sessions.map((x) => (
              <div key={x.jti} className="flex flex-col gap-0.5 rounded-lg border bg-background/40 px-3 py-2 text-sm sm:flex-row sm:items-center sm:gap-3">
                <span className="font-medium">{x.jti === session.jti ? ts.sessions.current : ts.sessions.other}</span>
                <span className="truncate text-xs text-muted-foreground sm:flex-1">{x.userAgent.replace(/\(.*?\)/, "").slice(0, 80) || ts.sessions.unknownBrowser}</span>
                <span className="text-xs text-muted-foreground">{ts.sessions.since(x.ip, relativeTime(locale, new Date(x.createdAt).toISOString()))}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><ListChecks className="size-4 text-primary" />{ts.completeness.title}</CardTitle>
              <CardDescription>{ts.completeness.descriptionBefore}<code className="font-mono">COMPLETENESS_IGNORE</code>{ts.completeness.descriptionMiddle}<code className="font-mono">recovery,loginUrl</code>{ts.completeness.descriptionAfter}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {ISSUE_KEYS.map((k) => (
              <div key={k} className="flex items-center justify-between rounded-lg border bg-background/40 px-3 py-2 text-sm">
                <span>{issueLabel(t, k)} <code className="ml-1 font-mono text-xs text-muted-foreground">{k}</code></span>
                {disabled.includes(k) ? <Badge tone="muted">{ts.completeness.off}</Badge> : <Badge tone="success">{ts.completeness.on}</Badge>}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><Languages className="size-4 text-primary" />{ts.language.title}</CardTitle>
              <CardDescription>{ts.language.description}</CardDescription>
            </div>
            <LanguageSwitcher variant="full" />
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            <code className="font-mono">APP_LOCALE</code>{ts.language.hintAfter}
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Palette className="size-4 text-primary" />{ts.appearance.title}</CardTitle>
                <CardDescription>{ts.appearance.description}</CardDescription>
              </div>
            </CardHeader>
            <CardContent><ThemeSwitcher /></CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" />{ts.session.title}</CardTitle>
                <CardDescription>{ts.session.signedInAs} <span className="font-medium text-foreground">{session.sub}</span> · {ts.session.maxAge(appConfig.sessionMaxAgeSeconds / 3600)}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {ts.session.changePasswordBefore}<code className="font-mono">scripts/hash-password.mjs</code>{ts.session.changePasswordAfter}
            </CardContent>
          </Card>
        </div>

        <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-muted-foreground">
          <Info className="size-3.5" />{ts.footer(pkg.version)}
        </p>
      </div>
    </div>
  );
}
