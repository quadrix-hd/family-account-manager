import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ChevronLeft, Mail, Phone, StickyNote, Pencil, Plus, KeyRound, CircleCheck, CircleAlert, ShieldCheck } from "lucide-react";
import { EntityAvatar } from "@/components/entity-avatar";
import { AccountsView } from "@/components/accounts-view";
import { CopyButton } from "@/components/copy-button";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { PersonDialog } from "@/components/entity-dialogs";
import { lookupOptions, useAccountRows } from "@/lib/domain/view-models";
import { useT } from "@/lib/i18n/client";
import { useTitle } from "@/lib/use-title";
import NotFoundPage from "./not-found";

export default function PersonPage() {
  const { id } = useParams();
  const t = useT();
  const m = t.people.detail;
  const { snap, rows, ready } = useAccountRows();
  const [editing, setEditing] = useState(false);
  const p = snap.persons.find((x) => x.id === Number(id));
  useTitle(p?.name ?? t.people.personFallback);
  const lookups = useMemo(() => lookupOptions(snap), [snap]);
  const mine = useMemo(() => (p ? rows.filter((r) => r.person?.id === p.id) : []), [rows, p]);

  if (!ready) return null;
  if (!p) return <NotFoundPage />;
  const active = mine.filter((r) => !r.archived);
  const complete = active.filter((r) => !r.issues.length).length;
  const avatar = p.avatar?.url ?? null;

  return (
    <>
      <Link to="/people" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{t.people.title}</Link>
      <div className="flex animate-slide-up flex-col gap-5 pb-6 md:flex-row md:items-center">
        <EntityAvatar name={p.name} src={avatar} size="xl" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {p.relation ? <span>{p.relation}</span> : null}
            {p.emails.map((e) => (
              <span key={e} className="flex items-center gap-1"><Mail className="size-3.5" />{e}<CopyButton value={e} label={m.email} /></span>
            ))}
            {p.phone ? <span className="flex items-center gap-1"><Phone className="size-3.5" />{p.phone}<CopyButton value={p.phone} label={m.phone} /></span> : null}
          </div>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline"><Link to={`/accounts/new?person=${p.id}`}><Plus />{m.newAccount}</Link></Button>
          <Button onClick={() => setEditing(true)}><Pencil />{t.common.edit}</Button>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={m.accounts} value={active.length} icon={KeyRound} hint={mine.length - active.length ? m.archived(mine.length - active.length) : undefined} />
        <StatCard label={m.complete} value={complete} icon={CircleCheck} tone="success" progress={active.length ? (complete / active.length) * 100 : 0} />
        <StatCard label={m.incomplete} value={active.length - complete} icon={CircleAlert} tone="warning" href={`/accounts?person=${p.id}&issue=any`} />
        <StatCard label={m.twoFactorActive} value={active.filter((a) => a.twoFactorStatus === "active").length} icon={ShieldCheck} />
      </div>

      {p.notes ? (
        <div className="mb-6 flex gap-3 rounded-xl border bg-card p-4 text-sm">
          <StickyNote className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <p className="whitespace-pre-wrap">{p.notes}</p>
        </div>
      ) : null}

      <h2 className="mb-3 text-sm font-semibold">{m.accountsOf(p.name)}</h2>
      <AccountsView key={p.id} rows={mine} lookups={lookups} fixed={{ person: String(p.id) }} syncUrl={false} />
      {editing ? <PersonDialog key={p.id} person={p} open={editing} onOpenChange={setEditing} /> : null}
    </>
  );
}
