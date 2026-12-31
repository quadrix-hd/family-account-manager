import { useCallback, useEffect, useState, useTransition } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import {
  ChevronLeft, AtSign, User, Globe, Hash, KeyRound, ShieldCheck, LifeBuoy, Vault, StickyNote, CircleAlert, Calendar, Tag, Building2, UserRound,
  CircleCheck, Archive, ArchiveRestore, Copy, ExternalLink, Pencil, Trash2, MoreHorizontal,
} from "lucide-react";
import { AccountIcon, ScoreRing } from "@/components/account-bits";
import { AccountStatusBadge, PasswordStatusBadge, TwoFactorBadge } from "@/components/status-badge";
import { CopyButton } from "@/components/copy-button";
import { EntityAvatar } from "@/components/entity-avatar";
import { CategoryIcon } from "@/components/category-icon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SecretsCard } from "@/components/vault/secrets-card";
import { api } from "@/lib/api";
import { useData } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { useAccountRows } from "@/lib/domain/view-models";
import { hostname, safeHref } from "@/lib/utils";
import { formatDate, relativeTime } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";
import { useTitle } from "@/lib/use-title";
import NotFound from "./not-found";

function Row({ icon: Icon, label, value, copy, mono, missing, children }: {
  icon: React.ElementType; label: string; value?: string; copy?: boolean; mono?: boolean; missing?: boolean; children?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className="grid grid-cols-[minmax(0,160px)_1fr] items-start gap-4 py-3 sm:grid-cols-[200px_1fr]">
      <dt className="flex items-center gap-2 text-[13px] text-muted-foreground"><Icon className="size-4 shrink-0" />{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-sm">
        {children ?? (value ? (
          <>
            <span className={mono ? "truncate font-mono text-[13px]" : "break-words"}>{value}</span>
            {copy ? <CopyButton value={value} label={label} /> : null}
          </>
        ) : (
          <span className={missing ? "text-warning" : "text-muted-foreground"}>{missing ? t.accountDetail.missing : "–"}</span>
        ))}
      </dd>
    </div>
  );
}

function AccountActions({ id, name, archived, loginUrl }: { id: number; name: string; archived: boolean; loginUrl: string }) {
  const navigate = useNavigate();
  const { refresh } = useData();
  const t = useT();
  const D = t.accountDetail;
  const A = t.errors.actions;
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<void>) =>
    start(async () => {
      try {
        await fn();
      } catch (e) {
        toast.error(errorMessage(t, e));
      }
    });
  return (
    <div className="flex flex-wrap gap-2">
      {loginUrl ? (
        <Button asChild variant="outline">
          <a href={loginUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />{D.openLogin}</a>
        </Button>
      ) : null}
      <Button asChild><Link to={`/accounts/${id}/edit`}><Pencil />{t.common.edit}</Link></Button>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const r = await api.bulkAccounts([id], { archived: !archived });
            toast.success(archived ? A.restored(r.updated) : A.archived(r.updated));
            await refresh();
          })
        }
      >
        {archived ? <><ArchiveRestore />{D.restore}</> : <><Archive />{D.archive}</>}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label={D.moreActions}><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() =>
              run(async () => {
                const r = await api.duplicateAccount(id, `${name} (${A.copySuffix})`);
                toast.success(A.copyCreated);
                await refresh();
                navigate(`/accounts/${r.account.id}/edit`);
              })
            }
          >
            <Copy />{D.duplicate}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        trigger={<Button variant="outline" size="icon" className="text-destructive" aria-label={t.common.delete}><Trash2 /></Button>}
        title={D.deleteTitle}
        description={D.deleteDescription}
        onConfirm={() =>
          run(async () => {
            const r = await api.deleteAccounts([id]);
            toast.success(A.accountsDeleted(r.deleted));
            navigate("/accounts");
            await refresh();
          })
        }
      />
    </div>
  );
}

export default function AccountDetailPage() {
  const id = Number(useParams().id);
  const t = useT();
  const locale = useLocale();
  const D = t.accountDetail;
  const { snap, rows, settings, ready } = useAccountRows();
  const a = rows.find((r) => r.id === id);
  useTitle(a?.name ?? D.fallbackTitle);

  // Secret envelope (only via GET /api/accounts/{id}) and active share count
  const hasSecret = !!a?.hasSecret;
  const updatedAt = a?.updatedAt;
  const [envelope, setEnvelope] = useState<{ id: number; value: string | null } | null>(null);
  useEffect(() => {
    let alive = true;
    if (!hasSecret) return;
    api.account(id).then(
      (r) => alive && setEnvelope({ id, value: r.account.secret || null }),
      (e) => alive && toast.error(errorMessage(t, e)),
    );
    return () => {
      alive = false;
    };
    // updatedAt: reload after the secret was changed elsewhere
  }, [id, hasSecret, updatedAt, t]);
  const [activeShares, setActiveShares] = useState(0);
  const loadShares = useCallback(() => {
    api.shares().then(
      (r) => setActiveShares(r.shares.filter((s) => s.accountId === id && s.active).length),
      () => setActiveShares(0),
    );
  }, [id]);
  useEffect(loadShares, [loadShares]);

  if (!ready) return null;
  if (!a) return <NotFound />;
  const envelopeValue = !a.hasSecret ? null : envelope?.id === id ? envelope.value : undefined;
  const provider = a.provider ? snap.providers.find((p) => p.id === a.provider!.id) : undefined;
  const person = a.person ? snap.persons.find((p) => p.id === a.person!.id) : undefined;
  const siblings = person ? rows.filter((r) => r.person?.id === person.id && r.id !== a.id && !r.archived).slice(0, 5) : [];

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/accounts" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{D.allAccounts}</Link>

      <div className="flex animate-slide-up flex-col gap-5 pb-6 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <AccountIcon a={a} size="xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-semibold tracking-tight">{a.name}</h1>
              {a.archived ? <Badge tone="muted">{D.archived}</Badge> : null}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <AccountStatusBadge value={a.accountStatus} />
              <PasswordStatusBadge value={a.passwordStatus} />
              <TwoFactorBadge value={a.twoFactorStatus} />
              <span className="ml-1 text-xs text-muted-foreground">{D.updatedAgo(a.id, relativeTime(locale, a.updatedAt))}</span>
            </div>
          </div>
        </div>
        <AccountActions id={a.id} name={a.name} archived={a.archived} loginUrl={a.effectiveLoginUrl} />
      </div>

      {a.issues.length ? (
        <div className="mb-5 flex animate-slide-up flex-col gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 sm:flex-row sm:items-center">
          <CircleAlert className="size-5 shrink-0 text-warning" />
          <div className="flex-1">
            <p className="text-sm font-medium">{D.missingInfo}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">{a.issues.map((i) => <Badge key={i} tone="warning">{t.accounts.issues[i]}</Badge>)}</div>
          </div>
          <Button asChild size="sm" variant="outline"><Link to={`/accounts/${a.id}/edit`}>{D.completeNow}</Link></Button>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid gap-4 lg:col-span-2">
          <SecretsCard
            source={{ accountId: a.id, title: a.name, provider: a.provider?.name, loginUrl: a.effectiveLoginUrl || undefined, username: a.username || undefined, email: a.loginEmail || undefined }}
            envelope={envelopeValue}
            hasSecret={a.hasSecret}
            publicUrl={settings?.publicUrl ?? ""}
            activeShares={activeShares}
            onShareCreated={loadShares}
          />
          <Card>
            <CardHeader><CardTitle>{D.login}</CardTitle></CardHeader>
            <CardContent className="pt-1">
              <dl className="divide-y">
                <Row icon={AtSign} label={D.loginEmail} value={a.loginEmail} copy missing={a.issues.includes("login")} />
                <Row icon={User} label={D.username} value={a.username} copy mono missing={a.issues.includes("login")} />
                <Row icon={Globe} label={D.loginUrl} missing={a.issues.includes("loginUrl")}>
                  {a.effectiveLoginUrl ? (
                    <>
                      <a href={a.effectiveLoginUrl} target="_blank" rel="noopener noreferrer" className="truncate text-primary hover:underline">{hostname(a.effectiveLoginUrl)}</a>
                      {!a.loginUrl ? <Badge tone="muted">{D.fromProvider}</Badge> : null}
                      <CopyButton value={a.effectiveLoginUrl} label={D.url} />
                    </>
                  ) : undefined}
                </Row>
                <Row icon={Hash} label={D.customerNumber} value={a.customerNumber} copy mono />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{D.securityRecovery}</CardTitle></CardHeader>
            <CardContent className="pt-1">
              <dl className="divide-y">
                <Row icon={KeyRound} label={D.passwordStatus}><PasswordStatusBadge value={a.passwordStatus} /></Row>
                <Row icon={ShieldCheck} label={D.twoFactor}><TwoFactorBadge value={a.twoFactorStatus} /></Row>
                <Row icon={Vault} label={D.passwordManager} value={a.passwordManagerRef} copy />
                <Row icon={LifeBuoy} label={D.recovery} missing={a.issues.includes("recovery")}>
                  {a.recovery ? <p className="whitespace-pre-wrap">{a.recovery}</p> : undefined}
                </Row>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><StickyNote className="size-4 text-muted-foreground" />{D.notes}</CardTitle></CardHeader>
            <CardContent>
              {a.notes ? <p className="text-sm leading-relaxed whitespace-pre-wrap">{a.notes}</p> : <p className="text-sm text-muted-foreground">{D.noNotes}</p>}
            </CardContent>
          </Card>
        </div>

        <div className="grid content-start gap-4">
          <Card>
            <CardContent className="grid gap-4 pt-5">
              <div className="flex items-center gap-3">
                <ScoreRing score={a.score} size={44} />
                <div>
                  <div className="text-lg font-semibold tabular">{a.score}%</div>
                  <div className="text-xs text-muted-foreground">{D.documented}</div>
                </div>
                {a.score === 100 ? <CircleCheck className="ml-auto size-5 text-success" /> : null}
              </div>
              <div className="h-px bg-border" />
              <div className="grid gap-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground"><UserRound className="size-4" />{D.person}</span>
                  {a.person ? (
                    <Link to={`/people/${a.person.id}`} className="flex items-center gap-2 hover:text-primary"><EntityAvatar name={a.person.name} src={a.personAvatar} size="xs" />{a.person.name}</Link>
                  ) : <span className="text-warning">{D.unknown}</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground"><Building2 className="size-4" />{D.provider}</span>
                  {a.provider ? <Link to={`/accounts?provider=${a.provider.id}`} className="hover:text-primary">{a.provider.name}</Link> : <span className="text-muted-foreground">–</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground"><Tag className="size-4" />{D.category}</span>
                  {a.category ? (
                    <Link to={`/accounts?category=${a.category.id}`} className="flex items-center gap-2 hover:text-primary"><CategoryIcon icon={a.categoryIcon} color={a.categoryColor} size="sm" />{a.category.name}</Link>
                  ) : <span className="text-muted-foreground">–</span>}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground"><Calendar className="size-4" />{D.created}</span>
                  <span className="text-muted-foreground">{formatDate(locale, a.createdAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-muted-foreground"><Calendar className="size-4" />{D.updated}</span>
                  <span className="text-muted-foreground">{formatDate(locale, a.updatedAt, true)}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {provider?.website || provider?.description ? (
            <Card>
              <CardHeader><CardTitle>{provider.name}</CardTitle></CardHeader>
              <CardContent className="grid gap-2 text-sm">
                {provider.description ? <p className="text-muted-foreground">{provider.description}</p> : null}
                {safeHref(provider.website) ? <a href={safeHref(provider.website)} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">{hostname(provider.website)}</a> : null}
              </CardContent>
            </Card>
          ) : null}

          {siblings.length ? (
            <Card>
              <CardHeader><CardTitle>{D.moreAccountsOf(person!.name)}</CardTitle></CardHeader>
              <CardContent className="grid gap-0.5 pt-2">
                {siblings.map((s) => (
                  <Link key={s.id} to={`/accounts/${s.id}`} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-accent/60">
                    <AccountIcon a={s} size="sm" /><span className="truncate">{s.name}</span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
