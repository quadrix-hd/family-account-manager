"use client";
import Link from "next/link";
import { useState } from "react";
import { Mail, Phone, Plus, UserPlus, Users, CircleAlert } from "lucide-react";
import type { Person } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { EntityAvatar } from "@/components/entity-avatar";
import { EmptyState } from "@/components/page-header";
import { PersonDialog } from "@/components/entity-dialogs";
import { ScoreRing } from "@/components/account-bits";
import { useT } from "@/lib/i18n/client";

type Item = { person: Person; avatar: string | null; count: number; incomplete: number; score: number; topProviders: string[] };

export function PeopleGrid({ people, openNew, orphan }: { people: Item[]; openNew: boolean; orphan: number }) {
  const [open, setOpen] = useState(openNew);
  const t = useT();
  const m = t.people;
  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setOpen(true)}><UserPlus />{m.addButton}</Button>
      </div>
      {people.length === 0 ? (
        <EmptyState icon={Users} title={m.emptyTitle} description={m.emptyDescription} action={<Button onClick={() => setOpen(true)}><Plus />{m.addPerson}</Button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map(({ person: p, avatar, count, incomplete, score, topProviders }, i) => (
            <Link
              key={p.id}
              href={`/people/${p.id}`}
              style={{ animationDelay: `${i * 30}ms` }}
              className="surface-glow group animate-slide-up rounded-xl border bg-card p-5 transition hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5"
            >
              <div className="flex items-center gap-4">
                <EntityAvatar name={p.name} src={avatar} size="lg" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{p.name}</div>
                  <div className="truncate text-sm text-muted-foreground">{p.relation || m.relationFallback}</div>
                </div>
                {count ? <ScoreRing score={score} size={34} /> : null}
              </div>
              <div className="mt-4 grid gap-1.5 text-[13px] text-muted-foreground">
                <div className="flex items-center gap-2 truncate"><Mail className="size-3.5 shrink-0" />{p.emails[0] ?? "–"}{p.emails.length > 1 ? <span className="text-xs">+{p.emails.length - 1}</span> : null}</div>
                <div className="flex items-center gap-2 truncate"><Phone className="size-3.5 shrink-0" />{p.phone || "–"}</div>
              </div>
              <div className="mt-4 flex items-center gap-3 border-t pt-3 text-[13px] whitespace-nowrap">
                <span><span className="font-semibold tabular">{count}</span> <span className="text-muted-foreground">{m.accounts(count)}</span></span>
                {incomplete ? <span className="flex items-center gap-1 text-warning"><CircleAlert className="size-3.5" />{m.incompleteCount(incomplete)}</span> : null}
                <span className="ml-auto truncate text-xs text-muted-foreground">{topProviders.join(", ")}</span>
              </div>
            </Link>
          ))}
          {orphan ? (
            <Link href="/accounts?person=none" className="grid place-items-center rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground transition hover:border-warning/40 hover:text-foreground">
              <div>
                <CircleAlert className="mx-auto mb-2 size-5 text-warning" />
                {m.orphan(orphan)}
              </div>
            </Link>
          ) : null}
        </div>
      )}
      {open ? <PersonDialog open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
