import { CircleCheck, CircleX, Database, ShieldCheck, Palette, ListChecks, Info, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeSwitcher } from "@/components/theme";
import { SettingsActions } from "./settings-actions";
import { VaultSettings } from "./vault-settings";
import { SessionsActions } from "./sessions";
import { listSessions } from "@/lib/auth/session-store";
import { LockKeyhole, MonitorSmartphone } from "lucide-react";
import { baserow, BaserowError } from "@/lib/baserow/client";
import { features, getFields, getSnapshot, tableId } from "@/lib/baserow/repository";
import { expectedFields, schema, type TableKey } from "@/lib/baserow/schema";
import { ISSUE_KEYS, ISSUE_LABELS } from "@/lib/domain/completeness";
import { appConfig, baserowEnv } from "@/lib/env";
import { requireSession } from "@/lib/auth/session";
import { formatDate, relativeTime } from "@/lib/utils";
import pkg from "../../../../package.json";

export const metadata = { title: "Einstellungen" };

async function schemaCheck() {
  const out: { key: TableKey; name: string; id: number; missing: string[]; wrongType: string[]; error?: string }[] = [];
  for (const key of Object.keys(schema.tables) as TableKey[]) {
    let id: number;
    try {
      id = tableId(key);
    } catch {
      out.push({ key, name: schema.tables[key].name, id: 0, missing: [], wrongType: [], error: "nicht konfiguriert (Table-ID fehlt in .env)" });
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
        } else if (e.type !== "primary" && f.type !== e.type) wrongType.push(`${e.name} (${f.type} statt ${e.type})`);
      }
      out.push({ key, name: schema.tables[key].name, id, missing, wrongType });
    } catch (err) {
      out.push({ key, name: schema.tables[key].name, id, missing: [], wrongType: [], error: err instanceof BaserowError ? err.userMessage : "Fehler" });
    }
  }
  return out;
}

export default async function SettingsPage() {
  const session = await requireSession();
  const env = baserowEnv();
  const [ping, checks, snap] = await Promise.all([baserow.ping(tableId("accounts")), schemaCheck(), getSnapshot()]);
  const disabled = appConfig.disabledChecks;
  const feats = features();
  const sessions = listSessions();
  const allOk = checks.every((c) => !c.error && !c.missing.length && !c.wrongType.length);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Einstellungen" description="Verbindung, Schema und Darstellung" />
      <div className="grid gap-4">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><Database className="size-4 text-primary" />Baserow-Verbindung</CardTitle>
              <CardDescription>Konfiguriert über Umgebungsvariablen (.env). Der API-Token verlässt nie den Server.</CardDescription>
            </div>
            {ping.ok ? <Badge tone="success"><CircleCheck />Verbunden · {ping.ms} ms</Badge> : <Badge tone="danger"><CircleX />Fehler</Badge>}
          </CardHeader>
          <CardContent>
            {!ping.ok ? <p className="mb-4 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{ping.error}</p> : null}
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted-foreground">BASEROW_URL</dt><dd className="font-mono text-[13px]">{env.BASEROW_URL}</dd></div>
              <div><dt className="text-xs text-muted-foreground">BASEROW_API_TOKEN</dt><dd className="font-mono text-[13px]">{"•".repeat(12)}{env.BASEROW_API_TOKEN.slice(-4)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Daten geladen</dt><dd>{formatDate(new Date(snap.loadedAt).toISOString(), true)} · Cache {appConfig.cacheTtlMs / 1000} s</dd></div>
              <div><dt className="text-xs text-muted-foreground">Öffentliche URL (Freigabe-Links)</dt><dd className="font-mono text-[13px]">{appConfig.publicUrl || "– (aus Aufruf abgeleitet, PUBLIC_URL setzen!)"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Vertrauenswürdige Proxys</dt><dd>TRUST_PROXY_HOPS = {appConfig.trustProxyHops}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Datensätze</dt><dd>{snap.accounts.length} Accounts · {snap.persons.length} Personen · {snap.providers.length} Anbieter · {snap.categories.length} Kategorien</dd></div>
            </dl>
            <SettingsActions />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><ListChecks className="size-4 text-primary" />Schema-Prüfung</CardTitle>
              <CardDescription>Vergleicht die Felder in Baserow mit <code className="font-mono">schema/baserow-schema.json</code>.</CardDescription>
            </div>
            {allOk ? <Badge tone="success"><CircleCheck />Alles passt</Badge> : <Badge tone="warning"><TriangleAlert />Abweichungen</Badge>}
          </CardHeader>
          <CardContent className="grid gap-2">
            {checks.map((c) => (
              <div key={c.key} className="flex flex-col gap-1 rounded-lg border bg-background/40 px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-2 text-sm">
                  {c.error || c.missing.length || c.wrongType.length ? <TriangleAlert className="size-4 text-warning" /> : <CircleCheck className="size-4 text-success" />}
                  <span className="font-medium">{c.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">Table-ID {c.id}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {c.error ?? (c.missing.length ? `Fehlt: ${c.missing.join(", ")}` : c.wrongType.length ? `Falscher Typ: ${c.wrongType.join(", ")}` : "vollständig")}
                </div>
              </div>
            ))}
            {!allOk ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Fehlende Felder ergänzt das Setup-Skript automatisch: <code className="font-mono">docker compose run --rm dashboard node scripts/setup-baserow.mjs --no-token</code>
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><LockKeyhole className="size-4 text-primary" />Tresor (Ende-zu-Ende-Verschlüsselung)</CardTitle>
              <CardDescription>Passwörter, 2FA-Secrets und geheime Notizen werden im Browser verschlüsselt. Der Server kennt weder Master-Passwort noch Schlüssel.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>{feats.vault ? <VaultSettings /> : <p className="text-sm text-muted-foreground">Nicht eingerichtet – Setup-Skript mit <code className="font-mono">--no-token</code> erneut ausführen und <code className="font-mono">BASEROW_SYSTEM_TABLE_ID</code> / <code className="font-mono">BASEROW_SHARES_TABLE_ID</code> eintragen.</p>}</CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><MonitorSmartphone className="size-4 text-primary" />Aktive Sitzungen</CardTitle>
              <CardDescription>Abmelden widerruft eine Sitzung sofort. Ein Neustart des Containers meldet alle ab.</CardDescription>
            </div>
            <SessionsActions others={Math.max(0, sessions.length - 1)} />
          </CardHeader>
          <CardContent className="grid gap-2">
            {sessions.map((x) => (
              <div key={x.jti} className="flex flex-col gap-0.5 rounded-lg border bg-background/40 px-3 py-2 text-sm sm:flex-row sm:items-center sm:gap-3">
                <span className="font-medium">{x.jti === session.jti ? "Diese Sitzung" : "Andere Sitzung"}</span>
                <span className="truncate text-xs text-muted-foreground sm:flex-1">{x.userAgent.replace(/\(.*?\)/, "").slice(0, 80) || "unbekannter Browser"}</span>
                <span className="text-xs text-muted-foreground">IP {x.ip} · seit {relativeTime(new Date(x.createdAt).toISOString())}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><ListChecks className="size-4 text-primary" />Vollständigkeitsregeln</CardTitle>
              <CardDescription>Einzelne Prüfungen per <code className="font-mono">COMPLETENESS_IGNORE</code> abschaltbar (z. B. <code className="font-mono">recovery,loginUrl</code>).</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {ISSUE_KEYS.map((k) => (
              <div key={k} className="flex items-center justify-between rounded-lg border bg-background/40 px-3 py-2 text-sm">
                <span>{ISSUE_LABELS[k]} <code className="ml-1 font-mono text-xs text-muted-foreground">{k}</code></span>
                {disabled.includes(k) ? <Badge tone="muted">aus</Badge> : <Badge tone="success">aktiv</Badge>}
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Palette className="size-4 text-primary" />Darstellung</CardTitle>
                <CardDescription>Wird im Browser gespeichert.</CardDescription>
              </div>
            </CardHeader>
            <CardContent><ThemeSwitcher /></CardContent>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4 text-primary" />Sitzung</CardTitle>
                <CardDescription>Angemeldet als <span className="font-medium text-foreground">{session.sub}</span> · max. {appConfig.sessionMaxAgeSeconds / 3600} h</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              Passwort ändern: neuen Hash mit <code className="font-mono">scripts/hash-password.mjs</code> erzeugen, in die .env eintragen, Container neu starten. Alle Sitzungen werden dabei ungültig.
            </CardContent>
          </Card>
        </div>

        <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-muted-foreground">
          <Info className="size-3.5" />Family Account Manager v{pkg.version} · Daten in Baserow · keine Passwörter gespeichert
        </p>
      </div>
    </div>
  );
}
