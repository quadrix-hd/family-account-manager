import Link from "next/link";
import { EntityAvatar } from "./entity-avatar";
import { cn, relativeTime } from "@/lib/utils";
import { ISSUE_LABELS } from "@/lib/domain/completeness";
import { Badge } from "./ui/badge";
import type { AccountRow } from "@/lib/domain/view-models";

/** Anbieter-Logo oder Initialen eines Accounts */
export function AccountIcon({ a, size = "md" }: { a: Pick<AccountRow, "name" | "provider" | "providerLogo">; size?: "sm" | "md" | "lg" | "xl" }) {
  return <EntityAvatar name={a.provider?.name || a.name} src={a.providerLogo} size={size} shape="square" />;
}

export function ScoreRing({ score, size = 28 }: { score: number; size?: number }) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  const color = score === 100 ? "var(--success)" : score >= 60 ? "var(--warning)" : "var(--destructive)";
  return (
    <svg width={size} height={size} className="-rotate-90" aria-label={`${score}% vollständig`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth="3" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
    </svg>
  );
}

export function AccountListItem({ a, showIssues, className }: { a: AccountRow; showIssues?: boolean; className?: string }) {
  return (
    <Link href={`/accounts/${a.id}`} className={cn("group flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-accent/60", className)}>
      <AccountIcon a={a} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{a.name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {[a.person?.name, a.loginEmail || a.username].filter(Boolean).join(" · ") || "Keine Login-Daten"}
        </div>
      </div>
      {showIssues ? (
        <div className="hidden max-w-[50%] flex-wrap justify-end gap-1 sm:flex">
          {a.issues.slice(0, 2).map((i) => (
            <Badge key={i} tone="warning">{ISSUE_LABELS[i]}</Badge>
          ))}
          {a.issues.length > 2 ? <Badge tone="muted">+{a.issues.length - 2}</Badge> : null}
        </div>
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(a.updatedAt)}</span>
      )}
    </Link>
  );
}
