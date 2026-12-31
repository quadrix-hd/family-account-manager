import { Link } from "react-router";
import { cn } from "@/lib/utils";

export function StatCard({
  label, value, icon: Icon, hint, href, tone = "default", progress, delay = 0,
}: {
  label: string; value: number | string; icon: React.ElementType; hint?: string; href?: string;
  tone?: "default" | "success" | "warning" | "danger"; progress?: number; delay?: number;
}) {
  const toneCls = { default: "text-primary bg-primary/10", success: "text-success bg-success/10", warning: "text-warning bg-warning/10", danger: "text-destructive bg-destructive/10" }[tone];
  const bar = { default: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-destructive" }[tone];
  const inner = (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className={cn(
        "surface-glow group relative h-full animate-slide-up overflow-hidden rounded-xl border bg-card p-4 transition-colors",
        href && "hover:border-primary/30",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
        <span className={cn("grid size-7 place-items-center rounded-lg", toneCls)}>
          <Icon className="size-3.5" />
        </span>
      </div>
      <div className="tabular mt-3 text-[28px] leading-none font-semibold tracking-tight">{value}</div>
      {hint ? <div className="mt-2 text-xs text-muted-foreground">{hint}</div> : null}
      {progress !== undefined ? (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full transition-all", bar)} style={{ width: `${Math.max(0, Math.min(100, progress))}%` }} />
        </div>
      ) : null}
    </div>
  );
  return href ? <Link to={href} className="block outline-none">{inner}</Link> : inner;
}
