import { useState } from "react";
import { KeyRound, PlugZap, RefreshCw, TriangleAlert, X } from "lucide-react";
import { Button } from "./ui/button";
import { useT } from "@/lib/i18n/client";

const KEY_WARNING_DISMISSED = "fam-key-warning-dismissed";

/** Shown when FAM_SECRET_KEY was not provided and the key lives in /data/secret.key next to the data. */
export function KeyWarningNotice() {
  const t = useT();
  const n = t.shell.notice;
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(KEY_WARNING_DISMISSED) === "1";
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  return (
    <div role="status" className="relative mb-6 flex animate-slide-up gap-3 rounded-xl border border-warning/30 bg-warning/5 p-4 pr-10 text-sm">
      <KeyRound className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="min-w-0">
        <p className="font-medium">{n.keyWarningTitle}</p>
        <p className="mt-1 text-muted-foreground">
          {n.keyWarningBefore}
          <code className="font-mono text-foreground">/data/secret.key</code>
          {n.keyWarningMiddle}
          <code className="font-mono text-foreground">.env</code>
          {n.keyWarningAfter}
        </p>
      </div>
      <button
        type="button"
        aria-label={n.dismiss}
        title={n.dismiss}
        onClick={() => {
          try {
            sessionStorage.setItem(KEY_WARNING_DISMISSED, "1");
          } catch {
            /* storage unavailable */
          }
          setHidden(true);
        }}
        className="absolute top-3 right-3 grid size-6 place-items-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/** Full-page notice when the snapshot could not be loaded at all. */
export function ConnectionNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  const n = t.shell.notice;
  return (
    <div className="mx-auto max-w-2xl animate-slide-up rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="flex items-center gap-3">
        <PlugZap className="size-5 text-destructive" />
        <h2 className="font-semibold">{n.connectionTitle}</h2>
      </div>
      <p className="mt-3 text-sm">{message}</p>
      <p className="mt-3 text-sm text-muted-foreground">
        {n.connectionHint}
        <code className="font-mono">docker compose ps</code> / <code className="font-mono">docker compose logs fam</code>
        {n.connectionHintAfter}
      </p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RefreshCw />
          {n.retry}
        </Button>
      ) : null}
    </div>
  );
}

/** Slim banner when a refresh failed but older data is still shown. */
export function StaleDataNotice({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  const n = t.shell.notice;
  return (
    <div role="status" className="mb-6 flex items-center gap-3 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-sm">
      <TriangleAlert className="size-4 shrink-0 text-warning" />
      <span className="flex-1 text-muted-foreground">{n.staleData}</span>
      <Button variant="ghost" size="sm" onClick={onRetry}>
        <RefreshCw />
        {n.retry}
      </Button>
    </div>
  );
}
