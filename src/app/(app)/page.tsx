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
import { currentHour } from "@/lib/i18n/format";
import { getT } from "@/lib/i18n/server";
import { computeStats, loadAccountRows, mediaUrl, sortByUpdated } from "@/lib/domain/view-models";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.dashboard.metaTitle };
}

export default async function DashboardPage() {
  const [{ snap, rows }, t] = await Promise.all([loadAccountRows(), getT()]);
  const m = t.dashboard;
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
  const greet = hour < 11 ? m.greeting.morning : hour < 18 ? m.greeting.day : m.greeting.evening;

  if (!s.total && !snap.persons.length)
    return (
      <>
        <PageHeader title={greet} description={m.welcome} />
        <EmptyState
          icon={Sparkles}
          title={m.empty.title}
          description={m.empty.description}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild><Link href="/people?new=1"><UserPlus />{m.empty.addPerson}</Link></Button>
              <Button asChild variant="outline"><Link href="/accounts/new"><Plus />{m.empty.addAccount}</Link></Button>
            </div>
          }
        />
      </>
    );

  return (
    <>
      <PageHeader
        title={greet}
        description={m.summary(s.total, s.persons, pct)}
        actions={
          <>
            <SearchButton />
            <Button asChild><Link href="/accounts/new"><Plus />{m.newAccount}</Link></Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        <StatCard label={m.stats.total} value={s.total} icon={KeyRound} href="/accounts" hint={s.archived ? m.stats.archived(s.archived) : m.stats.activelyManaged} delay={0} />
        <StatCard label={m.stats.persons} value={s.persons} icon={Users} href="/people" delay={40} />
        <StatCard label={m.stats.complete} value={s.complete} icon={CircleCheck} tone="success" progress={pct} hint={m.stats.completeHint(pct)} delay={80} />
        <StatCard label={m.stats.missingInfo} value={s.incomplete} icon={CircleAlert} tone="warning" href="/incomplete" delay={120} />
        <StatCard label={m.stats.loginUnknown} value={s.unknownEmail} icon={MailQuestion} tone={s.unknownEmail ? "danger" : "success"} href="/incomplete?issue=login" delay={160} />
        <StatCard label={m.stats.passwordUnknown} value={s.unknownPassword} icon={KeyRoundIcon} tone={s.unknownPassword ? "danger" : "success"} href="/incomplete?issue=password" delay={200} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2"><History className="size-4 text-muted-foreground" />{m.recent.title}</CardTitle>
              <CardDescription>{m.recent.description}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/accounts?sort=updated">{m.all} <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-0.5 pt-3">
            {recent.length ? recent.map((a) => <AccountListItem key={a.id} a={a} />) : <p className="py-6 text-center text-sm text-muted-foreground">{m.recent.empty}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>{m.quick.title}</CardTitle>
              <CardDescription>{m.quick.description}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-2 pt-3">
            {[
              { href: "/accounts/new", icon: Plus, label: m.quick.newAccount, sub: m.quick.newAccountSub },
              { href: "/people?new=1", icon: UserPlus, label: m.quick.addPerson, sub: m.quick.addPersonSub },
              { href: "/accounts", icon: Search, label: m.quick.search, sub: m.quick.searchSub },
              { href: "/incomplete", icon: ListChecks, label: m.quick.incomplete, sub: m.quick.incompleteSub(s.incomplete) },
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
              <CardTitle className="flex items-center gap-2"><CircleAlert className="size-4 text-warning" />{m.incomplete.title}</CardTitle>
              <CardDescription>{m.incomplete.description}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/incomplete">{m.all} <ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-0.5 pt-3">
            {incomplete.length ? (
              incomplete.map((a) => <AccountListItem key={a.id} a={a} showIssues />)
            ) : (
              <p className="flex items-center justify-center gap-2 py-6 text-sm text-success"><CircleCheck className="size-4" />{m.incomplete.allComplete}</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>{m.family.title}</CardTitle>
              <CardDescription>{m.family.description}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/people"><ArrowRight /></Link></Button>
          </CardHeader>
          <CardContent className="grid gap-1 pt-3">
            {family.length ? family.map((p) => (
              <Link key={p.id} href={`/people/${p.id}`} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-accent/60">
                <EntityAvatar name={p.name} src={mediaUrl(p.avatar?.name)} size="sm" />
                <span className="flex-1 truncate text-sm font-medium">{p.name}</span>
                {p.incomplete ? <span className="text-xs text-warning">{m.family.open(p.incomplete)}</span> : null}
                <span className="tabular w-8 text-right text-sm text-muted-foreground">{p.count}</span>
              </Link>
            )) : <p className="py-4 text-center text-sm text-muted-foreground">{m.family.empty}</p>}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <div>
              <CardTitle>{m.categories.title}</CardTitle>
              <CardDescription>{m.categories.description}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm"><Link href="/categories">{m.categories.manage} <ArrowRight /></Link></Button>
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
                    <span className="truncate text-muted-foreground group-hover:text-primary">{m.categories.uncategorized}</span>
                    <span className="tabular text-xs text-muted-foreground">{uncategorized}</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-muted-foreground/40" style={{ width: `${(uncategorized / maxCat) * 100}%` }} />
                  </div>
                </div>
              </Link>
            ) : null}
            {!catCounts.length && !uncategorized ? <p className="text-sm text-muted-foreground">{m.categories.empty}</p> : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
