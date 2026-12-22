import Link from "next/link";
import { CircleCheck, Pencil, PartyPopper } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { AccountIcon, ScoreRing } from "@/components/account-bits";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EntityAvatar } from "@/components/entity-avatar";
import { ISSUE_KEYS, ISSUE_LABELS } from "@/lib/domain/completeness";
import { loadAccountRows } from "@/lib/domain/view-models";
import { appConfig } from "@/lib/env";
import { cn } from "@/lib/utils";
import type { IssueKey } from "@/lib/types";

export const metadata = { title: "Unvollständige Accounts" };

export default async function IncompletePage({ searchParams }: { searchParams: Promise<{ issue?: string; person?: string }> }) {
  const [{ snap, rows }, sp] = await Promise.all([loadAccountRows(), searchParams]);
  const active = rows.filter((r) => !r.archived && r.issues.length);
  const enabled = ISSUE_KEYS.filter((k) => !appConfig.disabledChecks.includes(k));
  const issue = enabled.includes(sp.issue as IssueKey) ? (sp.issue as IssueKey) : null;
  const person = sp.person ? Number(sp.person) : null;
  const list = active
    .filter((a) => (!issue || a.issues.includes(issue)) && (!person || a.person?.id === person))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name, "de"));
  const href = (p: { issue?: string | null; person?: number | null }) => {
    const s = new URLSearchParams();
    const i = p.issue === undefined ? issue : p.issue;
    const pe = p.person === undefined ? person : p.person;
    if (i) s.set("issue", i);
    if (pe) s.set("person", String(pe));
    return `/incomplete${s.size ? `?${s}` : ""}`;
  };
  const chip = "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px] transition hover:border-primary/40";

  return (
    <>
      <PageHeader title="Unvollständige Accounts" description="Automatisch erkannte Lücken in der Dokumentation – die mit den meisten fehlenden Infos zuerst." />
      {active.length === 0 ? (
        <EmptyState icon={PartyPopper} title="Alles vollständig!" description="Für alle aktiven Accounts sind die wichtigen Informationen hinterlegt." />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <Link href={href({ issue: null })} className={cn(chip, !issue && "border-primary/50 bg-primary/10 text-foreground")}>
              Alle <span className="tabular text-muted-foreground">{active.filter((a) => !person || a.person?.id === person).length}</span>
            </Link>
            {enabled.map((k) => {
              const n = active.filter((a) => a.issues.includes(k) && (!person || a.person?.id === person)).length;
              return (
                <Link key={k} href={href({ issue: k })} className={cn(chip, issue === k && "border-primary/50 bg-primary/10 text-foreground", !n && "opacity-50")}>
                  {ISSUE_LABELS[k]} <span className="tabular text-muted-foreground">{n}</span>
                </Link>
              );
            })}
          </div>
          <div className="mb-5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-muted-foreground">Person:</span>
            <Link href={href({ person: null })} className={cn("rounded-md px-2 py-1 text-xs", !person ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>Alle</Link>
            {snap.persons.map((p) => (
              <Link key={p.id} href={href({ person: p.id })} className={cn("rounded-md px-2 py-1 text-xs", person === p.id ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>{p.name}</Link>
            ))}
          </div>

          {list.length === 0 ? (
            <EmptyState icon={CircleCheck} title="Keine Treffer" description="Für diese Auswahl ist alles vollständig." />
          ) : (
            <div className="grid gap-2">
              {list.map((a, i) => (
                <div key={a.id} style={{ animationDelay: `${Math.min(i, 15) * 15}ms` }} className="flex animate-slide-up flex-col gap-3 rounded-xl border bg-card p-3.5 sm:flex-row sm:items-center">
                  <Link href={`/accounts/${a.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <AccountIcon a={a} />
                    <div className="min-w-0">
                      <div className="truncate font-medium hover:text-primary">{a.name}</div>
                      <div className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        {a.person ? <><EntityAvatar name={a.person.name} src={a.personAvatar} size="xs" />{a.person.name}</> : "Ohne Person"}
                        {a.provider ? ` · ${a.provider.name}` : ""}
                      </div>
                    </div>
                  </Link>
                  <div className="flex flex-wrap gap-1.5 sm:max-w-[50%] sm:justify-end">
                    {a.issues.map((k) => <Badge key={k} tone={k === issue ? "danger" : "warning"}>{ISSUE_LABELS[k]}</Badge>)}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular"><ScoreRing score={a.score} size={22} />{a.score}%</span>
                    <Button asChild size="sm" variant="outline"><Link href={`/accounts/${a.id}/edit`}><Pencil />Ergänzen</Link></Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
