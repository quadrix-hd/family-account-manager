import Link from "next/link";
import {
  KeyRound, Users, CircleCheck, CircleAlert, MailQuestion, KeyRoundIcon, Plus, UserPlus, Search, ListChecks, ArrowRight, History, Sparkles,
} from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AccountListItem } from "@/components/account-bits";
import { CategoryIcon, categoryColor } from "@/components/category-icon";
import { EntityAvatar } from "@/components/entity-avatar";
import { SearchButton } from "@/components/search-button";
import { currentHour } from "@/lib/utils";
import { computeStats, loadAccountRows, mediaUrl, sortByUpdated } from "@/lib/domain/view-models";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { snap, rows } = await loadAccountRows();
  const active = rows.filter((r) => !r.archived);
  const s = computeStats(rows, snap);
  const pct = s.total ? Math.round((s.complete / s.total) * 100) : 0;
  const recent = sortByUpdated(active).slice(0, 6);
  const incomplete = [...active].filter((r) => r.issues.length).sort((a, b) => b.issues.length - a.issues.length).slice(0, 6);
  const catCounts = snap.categories
    .map((c) => ({ ...c, count: active.filter((a) => a.category?.id === c.id).length }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);
  const uncategorized = active.filter((a) => !a.category).length;
  const maxCat = Math.max(1, ...catCounts.map((c) => c.count), uncategorized);
  const family = snap.persons
    .map((p) => {
      const mine = active.filter((a) => a.person?.id === p.id);
      return { ...p, count: mine.length, incomplete: mine.filter((a) => a.issues.length).length };
    })
    .sort((a, b) => b.count - a.count);

  const hour = currentHour();
  const greet = hour < 11 ? "Guten Morgen" : hour < 18 ? "Hallo" : "Guten Abend";

  if (!s.total && !snap.persons.length)
    return (
      <>
        <PageHeader title={greet} description="Willkommen im Family Account Manager." />
        <EmptyState
          icon={Sparkles}
          title="Noch keine Daten"
          description="Lege zuerst die Familienmitglieder an und erfasse dann ihre Accounts. Kategorien sind bereits vorbereitet."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild><Link href="/people?new=1"><UserPlus />Familienmitglied anlegen</Link></Button>
              <Button asChild variant="outline"><Link href="/accounts/new"><Plus />Account erfassen</Link></Button>
            </div>
          }
        />
      </>
    );

  return (
    <>
      <PageHeader
        title={greet}
        description={`${s.total} Accounts von ${s.persons} Familienmitgliedern – ${pct}% vollständig dokumentiert.`}
        actions={
          <>
            <SearchButton />
            <Button asChild><Link href="/accounts/new"><Plus />Neuer Account</Link></Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <StatCard label="Accounts gesamt" value={s.total} icon={KeyRound} href="/accounts" hint={s.archived ? `+${s.archived} archiviert` : "aktiv geführt"} delay={0} />
        <StatCard label="Familienmitglieder" value={s.persons} icon={Users} href="/people" delay={40} />
        <StatCard label="Vollständig" value={s.complete} icon={CircleCheck} tone="success" progress={pct} hint={`${pct}% aller Accounts`} delay={80} />
        <StatCard label="Fehlende Infos" value={s.incomplete} icon={CircleAlert} tone="warning" href="/incomplete" delay={120} />
        <StatCard label="Login-E-Mail unbekannt" value={s.unknownEmail} icon={MailQuestion} tone={s.unknownEmail ? "danger" : "success"} href="/incomplete?issue=loginEmail" delay={160} />
        <StatCard label="Passwort unbekannt" value={s.unknownPassword} icon={KeyRoundIcon} tone={s.unknownPassword ? "danger" : "success"} href="/incomplete?issue=password" delay={200} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><History className="size-4 text-muted-foreground" />Zuletzt bearbeitet</CardTitle>
              <CardDescription>Die neuesten Änderungen in Baserow</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/accounts?sort=updated">Alle <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-0.5 pt-3">
            {recent.length ? recent.map((a) => <AccountListItem key={a.id} a={a} />) : <p className="py-6 text-center text-sm text-muted-foreground">Noch keine Accounts.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Schnellaktionen</CardTitle>
              <CardDescription>Häufige Aufgaben</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 pt-3">
            {[
              { href: "/accounts/new", icon: Plus, label: "Neuen Account erstellen", sub: "Login-Daten dokumentieren" },
              { href: "/people?new=1", icon: UserPlus, label: "Familienmitglied anlegen", sub: "Person hinzufügen" },
              { href: "/accounts", icon: Search, label: "Account suchen", sub: "Liste mit Filtern öffnen" },
              { href: "/incomplete", icon: ListChecks, label: "Unvollständige anzeigen", sub: `${s.incomplete} Accounts mit Lücken` },
            ].map((q) => (
              <Link key={q.href} href={q.href} className="group flex items-center gap-3 rounded-lg border bg-background/40 p-3 transition hover:border-primary/30 hover:bg-accent/50">
                <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary"><q.icon className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{q.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{q.sub}</span>
                </span>
                <ArrowRight className="size-4 -translate-x-1 text-muted-foreground opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><CircleAlert className="size-4 text-warning" />Unvollständige Accounts</CardTitle>
              <CardDescription>Accounts mit den meisten Lücken zuerst</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/incomplete">Alle <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-0.5 pt-3">
            {incomplete.length ? (
              incomplete.map((a) => <AccountListItem key={a.id} a={a} showIssues />)
            ) : (
              <p className="flex items-center justify-center gap-2 py-6 text-sm text-success"><CircleCheck className="size-4" />Alles vollständig dokumentiert.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Familie</CardTitle>
              <CardDescription>Accounts pro Person</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/people"><ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-1 pt-3">
            {family.length ? family.map((p) => (
              <Link key={p.id} href={`/people/${p.id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-accent/60">
                <EntityAvatar name={p.name} src={mediaUrl(p.avatar?.name)} size="sm" />
                <span className="flex-1 truncate text-sm font-medium">{p.name}</span>
                {p.incomplete ? <span className="text-xs text-warning">{p.incomplete} offen</span> : null}
                <span className="tabular w-8 text-right text-sm text-muted-foreground">{p.count}</span>
              </Link>
            )) : <p className="py-4 text-center text-sm text-muted-foreground">Noch keine Personen.</p>}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <div>
              <CardTitle>Kategorien</CardTitle>
              <CardDescription>Verteilung der aktiven Accounts</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/categories">Verwalten <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-2.5 pt-4 sm:grid-cols-2 lg:grid-cols-3">
            {catCounts.map((c) => (
              <Link key={c.id} href={`/accounts?category=${c.id}`} className="group flex items-center gap-3">
                <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate group-hover:text-primary">{c.name}</span>
                    <span className="tabular text-xs text-muted-foreground">{c.count}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${(c.count / maxCat) * 100}%`, background: categoryColor(c.color) }} />
                  </div>
                </div>
              </Link>
            ))}
            {uncategorized ? (
              <Link href="/accounts?category=none" className="group flex items-center gap-3">
                <CategoryIcon size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate text-muted-foreground group-hover:text-primary">Ohne Kategorie</span>
                    <span className="tabular text-xs text-muted-foreground">{uncategorized}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-muted-foreground/40" style={{ width: `${(uncategorized / maxCat) * 100}%` }} />
                  </div>
                </div>
              </Link>
            ) : null}
            {!catCounts.length && !uncategorized ? <p className="text-sm text-muted-foreground">Noch keine Accounts kategorisiert.</p> : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
