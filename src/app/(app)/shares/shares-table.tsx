"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Ban, Eraser, KeyRound, Link2, LockKeyhole } from "lucide-react";
import type { Share } from "@/lib/types";
import { purgeInactiveShares, revokeShares } from "@/app/actions/shares";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/page-header";
import { formatDate, relativeTime } from "@/lib/utils";

function status(s: Share): { tone: "success" | "muted" | "danger" | "warning"; label: string } {
  if (s.revoked) return { tone: "danger", label: "Widerrufen" };
  if (s.active) return { tone: "success", label: "Aktiv" };
  if (s.maxViews !== null && s.views >= s.maxViews) return { tone: "muted", label: "Verbraucht" };
  if (s.expiresAt && Date.parse(s.expiresAt) < Date.now()) return { tone: "muted", label: "Abgelaufen" };
  return { tone: "warning", label: "Inaktiv" };
}

export function SharesTable({ shares, accountNames }: { shares: Share[]; accountNames: Record<number, string> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showAll, setShowAll] = useState(false);
  const list = showAll ? shares : shares.filter((s) => s.active);
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message ?? "Erledigt");
      else toast.error(r.error);
      router.refresh();
    });

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border bg-card/40 p-0.5 text-[13px]">
          <button onClick={() => setShowAll(false)} className={`rounded px-3 py-1.5 ${!showAll ? "bg-accent text-foreground" : "text-muted-foreground"}`}>Aktiv</button>
          <button onClick={() => setShowAll(true)} className={`rounded px-3 py-1.5 ${showAll ? "bg-accent text-foreground" : "text-muted-foreground"}`}>Alle ({shares.length})</button>
        </div>
        <Button variant="outline" size="sm" className="ml-auto" disabled={pending} onClick={() => run(purgeInactiveShares)}>
          <Eraser />Abgelaufene bereinigen
        </Button>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Link2} title={showAll ? "Noch keine Freigaben" : "Keine aktiven Freigaben"} description="Links erstellst du auf der Detailseite eines Accounts über „Teilen“." />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b bg-muted/30 text-left text-[12px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Account</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Aufrufe</th>
                  <th className="px-3 py-2.5 font-medium">Läuft ab</th>
                  <th className="px-3 py-2.5 font-medium">Erstellt</th>
                  <th className="w-28" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((s) => {
                  const st = status(s);
                  return (
                    <tr key={s.id} className="hover:bg-accent/40">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary"><KeyRound className="size-3.5" /></span>
                          <div className="min-w-0">
                            {s.accountRowId && accountNames[s.accountRowId] ? (
                              <Link href={`/accounts/${s.accountRowId}`} className="font-medium hover:text-primary">{accountNames[s.accountRowId]}</Link>
                            ) : <span className="font-medium">{s.label || "–"}</span>}
                            {s.hasPassphrase ? <div className="flex items-center gap-1 text-xs text-muted-foreground"><LockKeyhole className="size-3" />mit Passphrase</div> : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="px-3 py-2.5 tabular">
                        {s.views}{s.maxViews !== null ? ` / ${s.maxViews}` : ""}
                        {s.lastViewedAt ? <div className="text-xs text-muted-foreground">zuletzt {relativeTime(s.lastViewedAt)}</div> : null}
                      </td>
                      <td className="px-3 py-2.5 text-[13px] text-muted-foreground">{formatDate(s.expiresAt, true)}</td>
                      <td className="px-3 py-2.5 text-[13px] text-muted-foreground">{relativeTime(s.createdAt)}</td>
                      <td className="pr-3 text-right">
                        {s.active ? (
                          <Button variant="outline" size="sm" className="text-destructive" disabled={pending} onClick={() => run(() => revokeShares([s.id]))}>
                            <Ban />Widerrufen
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
        Den Link selbst kann die App nicht erneut anzeigen – der Schlüssel existiert nur im Link. Nach Ablauf oder Widerruf wird der Chiffretext gelöscht.
      </p>
    </div>
  );
}
