import { CircleAlert, PlugZap } from "lucide-react";
import { configIssueText, type ConfigIssue } from "@/lib/env";
import { getT } from "@/lib/i18n/server";

export async function ConfigNotice({ issues }: { issues: ConfigIssue[] }) {
  const t = await getT();
  const n = t.shell.notice;
  return (
    <div className="mx-auto max-w-2xl animate-slide-up rounded-xl border border-warning/30 bg-warning/5 p-6">
      <div className="flex items-center gap-3">
        <CircleAlert className="size-5 text-warning" />
        <h2 className="font-semibold">{n.configTitle}</h2>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        {n.configBefore}<code className="font-mono">.env</code>{n.configMiddle}
        <code className="font-mono">docker compose up -d</code>{n.configAfter}
      </p>
      <ul className="mt-4 grid gap-1.5 text-sm">
        {issues.map((i) => (
          <li key={i.variable} className="flex gap-2 font-mono text-[13px]">
            <span className="text-warning">{i.variable}</span>
            <span className="text-muted-foreground">– {configIssueText(t, i)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm text-muted-foreground">
        {n.setupBefore}<code className="font-mono text-foreground">docker compose run --rm dashboard node scripts/setup-baserow.mjs</code>
        {n.setupMiddle}<code className="font-mono">docs/02-baserow-setup.md</code>{n.setupAfter}
      </p>
    </div>
  );
}

export async function ConnectionNotice({ message }: { message: string }) {
  const t = await getT();
  const n = t.shell.notice;
  return (
    <div className="mx-auto max-w-2xl animate-slide-up rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="flex items-center gap-3">
        <PlugZap className="size-5 text-destructive" />
        <h2 className="font-semibold">{n.connectionTitle}</h2>
      </div>
      <p className="mt-3 text-sm">{message}</p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>{n.runningBefore}<code className="font-mono">docker compose ps</code>{n.runningAfter}</li>
        <li>{n.networkBefore}<code className="font-mono">baserow-shared</code>{n.networkAfter}</li>
        <li>{n.configCheckBefore}<code className="font-mono">BASEROW_URL</code>{n.configCheckAfter}</li>
      </ul>
    </div>
  );
}
