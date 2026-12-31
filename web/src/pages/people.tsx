import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Mail, Phone, Plus, UserPlus, Users, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EntityAvatar } from "@/components/entity-avatar";
import { EmptyState, PageHeader } from "@/components/page-header";
import { PersonDialog } from "@/components/entity-dialogs";
import { ScoreRing } from "@/components/account-bits";
import { useT } from "@/lib/i18n/client";
import { useAccountRows } from "@/lib/domain/view-models";
import { useTitle } from "@/lib/use-title";

export default function PeoplePage() {
  const t = useT();
  const m = t.people;
  useTitle(m.title);
  const { snap, rows, ready } = useAccountRows();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState(sp.get("new") === "1");

  const { people, orphan } = useMemo(() => {
    const active = rows.filter((r) => !r.archived);
    const people = snap.persons.map((p) => {
      const mine = active.filter((a) => a.person?.id === p.id);
      return {
        person: p,
        avatar: p.avatar?.url ?? null,
        count: mine.length,
        incomplete: mine.filter((a) => a.issues.length).length,
        score: mine.length ? Math.round(mine.reduce((s, a) => s + a.score, 0) / mine.length) : 100,
        topProviders: [...new Set(mine.map((a) => a.provider?.name).filter(Boolean) as string[])].slice(0, 4),
      };
    });
    return { people, orphan: active.filter((a) => !a.person).length };
  }, [snap, rows]);

  const setDialog = (o: boolean) => {
    setOpen(o);
    if (!o && sp.has("new")) {
      sp.delete("new");
      setSp(sp, { replace: true });
    }
  };

  if (!ready) return null;
  return (
    <>
      <PageHeader title={m.title} description={m.summary(snap.persons.length, orphan)} />
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setDialog(true)}><UserPlus />{m.addButton}</Button>
      </div>
      {people.length === 0 ? (
        <EmptyState icon={Users} title={m.emptyTitle} description={m.emptyDescription} action={<Button onClick={() => setDialog(true)}><Plus />{m.addPerson}</Button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map(({ person: p, avatar, count, incomplete, score, topProviders }, i) => (
            <Link
              key={p.id}
              to={`/people/${p.id}`}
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
            <Link to="/accounts?person=none" className="grid place-items-center rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground transition hover:border-warning/40 hover:text-foreground">
              <div>
                <CircleAlert className="mx-auto mb-2 size-5 text-warning" />
                {m.orphan(orphan)}
              </div>
            </Link>
          ) : null}
        </div>
      )}
      {open ? <PersonDialog open={open} onOpenChange={setDialog} /> : null}
    </>
  );
}
