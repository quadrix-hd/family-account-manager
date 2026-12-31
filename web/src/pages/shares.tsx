import { useCallback, useEffect, useState, useTransition } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Ban, Eraser, KeyRound, Link2, LockKeyhole } from "lucide-react";
import { api } from "@/lib/api";
import type { ApiShare as Share } from "@/lib/api-types";
import { useData } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/page-header";
import { formatDate, relativeTime } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/dictionary";
import { useTitle } from "@/lib/use-title";

export default function SharesPage() {
  const t = useT();
  useTitle(t.shares.title);
  const { data } = useData();
  const [shares, setShares] = useState<Share[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const reload = useCallback(async () => {
    try {
      setShares((await api.shares()).shares);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void reload();
  }, [reload]);
  const names = Object.fromEntries((data?.accounts ?? []).map((a) => [a.id, a.name]));
  if (error && !shares) return <p className="p-8 text-sm text-destructive">{errorMessage(t, error)}</p>;
  if (!shares) return null;
  const active = shares.filter((s) => s.active).length;
  return (
    <>
      <PageHeader title={t.shares.title} description={t.shares.summary(active)} />
      <SharesTable shares={shares} accountNames={names} reload={reload} />
    </>
  );
}

function status(t: Messages, s: Share): { tone: "success" | "muted" | "danger" | "warning"; label: string } {
  const L = t.shares.status;
  if (s.revoked) return { tone: "danger", label: L.revoked };
  if (s.active) return { tone: "success", label: L.active };
  if (s.maxViews !== null && s.views >= s.maxViews) return { tone: "muted", label: L.used };
  if (s.expiresAt && Date.parse(s.expiresAt) < Date.now()) return { tone: "muted", label: L.expired };
  return { tone: "warning", label: L.inactive };
}

function SharesTable({ shares, accountNames, reload }: { shares: Share[]; accountNames: Record<number, string>; reload: () => Promise<void> }) {
  const t = useT();
  const locale = useLocale();
  const S = t.shares;
  const [pending, start] = useTransition();
  const [showAll, setShowAll] = useState(false);
  const list = showAll ? shares : shares.filter((s) => s.active);
  const A = t.errors.actions;
  /** Runs a mutation; `fn` resolves to the success message. */
  const run = (fn: () => Promise<string>) =>
    start(async () => {
      try {
        toast.success((await fn()) || S.done);
      } catch (e) {
        toast.error(errorMessage(t, e));
      }
      await reload();
    });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border bg-card/40 p-0.5 text-[13px]">
          <button onClick={() => setShowAll(false)} className={`rounded px-3 py-1.5 ${!showAll ? "bg-accent text-foreground" : "text-muted-foreground"}`}>{S.filterActive}</button>
          <button onClick={() => setShowAll(true)} className={`rounded px-3 py-1.5 ${showAll ? "bg-accent text-foreground" : "text-muted-foreground"}`}>{S.filterAll(shares.length)}</button>
        </div>
        <Button variant="outline" size="sm" className="ml-auto" disabled={pending} onClick={() => run(async () => A.sharesPurged((await api.purgeShares()).deleted))}>
          <Eraser />{S.purge}
        </Button>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Link2} title={showAll ? S.emptyAll : S.emptyActive} description={S.emptyDescription} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b bg-muted/30 text-left text-[12px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{S.colAccount}</th>
                  <th className="px-3 py-2.5 font-medium">{S.colStatus}</th>
                  <th className="px-3 py-2.5 font-medium">{S.colViews}</th>
                  <th className="px-3 py-2.5 font-medium">{S.colExpires}</th>
                  <th className="px-3 py-2.5 font-medium">{S.colCreated}</th>
                  <th className="w-28" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((s) => {
                  const st = status(t, s);
                  return (
                    <tr key={s.id} className="hover:bg-accent/40">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary"><KeyRound className="size-3.5" /></span>
                          <div className="min-w-0">
                            {s.accountId && accountNames[s.accountId] ? (
                              <Link to={`/accounts/${s.accountId}`} className="font-medium hover:text-primary">{accountNames[s.accountId]}</Link>
                            ) : <span className="font-medium">{s.label || "–"}</span>}
                            {s.hasPassphrase ? <div className="flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="size-3" />{S.withPassphrase}</div> : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="px-3 py-2.5 tabular">
                        {s.views}{s.maxViews !== null ? ` / ${s.maxViews}` : ""}
                        {s.lastViewedAt ? <div className="text-xs text-muted-foreground">{S.lastViewed(relativeTime(locale, s.lastViewedAt))}</div> : null}
                      </td>
                      <td className="px-3 py-2.5 text-[13px] text-muted-foreground">{formatDate(locale, s.expiresAt, true)}</td>
                      <td className="px-3 py-2.5 text-[13px] text-muted-foreground">{relativeTime(locale, s.createdAt)}</td>
                      <td className="pr-3 text-right">
                        {s.active ? (
                          <Button variant="outline" size="sm" className="text-destructive" disabled={pending} onClick={() => run(async () => A.sharesRevoked((await api.revokeShares([s.id])).revoked))}>
                            <Ban />{S.revoke}
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {S.footnote}
      </p>
    </div>
  );
}
