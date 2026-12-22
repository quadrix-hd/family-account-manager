import { CircleAlert, PlugZap } from "lucide-react";
import type { ConfigIssue } from "@/lib/env";

export function ConfigNotice({ issues }: { issues: ConfigIssue[] }) {
  return (
    <div className="mx-auto max-w-2xl animate-slide-up rounded-xl border border-warning/30 bg-warning/5 p-6">
      <div className="flex items-center gap-3">
        <CircleAlert className="size-5 text-warning" />
        <h2 className="font-semibold">Baserow-Verbindung ist noch nicht konfiguriert</h2>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Folgende Umgebungsvariablen fehlen oder sind ungültig. Trage sie in die <code className="font-mono">.env</code> des
        Dashboards ein und starte den Container neu (<code className="font-mono">docker compose up -d</code>).
      </p>
      <ul className="mt-4 grid gap-1.5 text-sm">
        {issues.map((i) => (
          <li key={i.variable} className="flex gap-2 font-mono text-[13px]">
            <span className="text-warning">{i.variable}</span>
            <span className="text-muted-foreground">– {i.message}</span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm text-muted-foreground">
        Am einfachsten: <code className="font-mono text-foreground">docker compose run --rm dashboard node scripts/setup-baserow.mjs</code> legt
        Tabellen und Token automatisch an und gibt alle Werte aus. Details: <code className="font-mono">docs/02-baserow-einrichtung.md</code>.
      </p>
    </div>
  );
}

export function ConnectionNotice({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-2xl animate-slide-up rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="flex items-center gap-3">
        <PlugZap className="size-5 text-destructive" />
        <h2 className="font-semibold">Keine Verbindung zu Baserow</h2>
      </div>
      <p className="mt-3 text-sm">{message}</p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Läuft Baserow? <code className="font-mono">docker compose ps</code> im Baserow-Verzeichnis</li>
        <li>Ist das Dashboard im selben Docker-Netzwerk (Standard: <code className="font-mono">baserow-shared</code>)?</li>
        <li>Stimmen <code className="font-mono">BASEROW_URL</code>, Token und Table-IDs? → Einstellungen / Schema-Prüfung</li>
      </ul>
    </div>
  );
}
