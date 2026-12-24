import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Mail, Phone, StickyNote } from "lucide-react";
import { EntityAvatar } from "@/components/entity-avatar";
import { AccountsView } from "@/components/accounts-view";
import { CopyButton } from "@/components/copy-button";
import { StatCard } from "@/components/stat-card";
import { PersonEditButton } from "./person-edit";
import { loadAccountRows, lookupOptions, mediaUrl } from "@/lib/domain/view-models";
import { KeyRound, CircleCheck, CircleAlert, ShieldCheck } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { snap } = await loadAccountRows().catch(() => ({ snap: { persons: [] as { id: number; name: string }[] } }));
  return { title: snap.persons.find((p) => p.id === Number(id))?.name ?? "Person" };
}

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { snap, rows } = await loadAccountRows();
  const p = snap.persons.find((x) => x.id === Number(id));
  if (!p) notFound();
  const mine = rows.filter((r) => r.person?.id === p.id);
  const active = mine.filter((r) => !r.archived);
  const complete = active.filter((r) => !r.issues.length).length;
  const avatar = mediaUrl(p.avatar?.name);

  return (
    <>
      <Link href="/people" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />Familienmitglieder</Link>
      <div className="flex animate-slide-up flex-col gap-5 pb-6 md:flex-row md:items-center">
        <EntityAvatar name={p.name} src={avatar} size="xl" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{p.name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {p.relation ? <span>{p.relation}</span> : null}
            {p.emails.map((e) => (
              <span key={e} className="flex items-center gap-1"><Mail className="size-3.5" />{e}<CopyButton value={e} label="E-Mail" /></span>
            ))}
            {p.phone ? <span className="flex items-center gap-1"><Phone className="size-3.5" />{p.phone}<CopyButton value={p.phone} label="Telefon" /></span> : null}
          </div>
        </div>
        <PersonEditButton person={p} avatar={avatar} />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Accounts" value={active.length} icon={KeyRound} hint={mine.length - active.length ? `+${mine.length - active.length} archiviert` : undefined} />
        <StatCard label="Vollständig" value={complete} icon={CircleCheck} tone="success" progress={active.length ? (complete / active.length) * 100 : 0} />
        <StatCard label="Unvollständig" value={active.length - complete} icon={CircleAlert} tone="warning" href={`/accounts?person=${p.id}&issue=any`} />
        <StatCard label="2FA aktiv" value={active.filter((a) => a.twoFactorStatus === "active").length} icon={ShieldCheck} />
      </div>

      {p.notes ? (
        <div className="mb-6 flex gap-3 rounded-xl border bg-card p-4 text-sm">
          <StickyNote className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <p className="whitespace-pre-wrap">{p.notes}</p>
        </div>
      ) : null}

      <h2 className="mb-3 text-sm font-semibold">Accounts von {p.name}</h2>
      <AccountsView rows={mine} lookups={lookupOptions(snap)} fixed={{ person: String(p.id) }} syncUrl={false} />
    </>
  );
}
