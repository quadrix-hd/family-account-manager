"use client";
import { useEffect, useState } from "react";
import { parseTotp, totpCode } from "@/lib/crypto/totp";
import { CopyButton } from "@/components/copy-button";
import { useT } from "@/lib/i18n/client";

/** Live 2FA code with countdown */
export function TotpCode({ secret }: { secret: string }) {
  const t = useT();
  const [state, setState] = useState<{ code: string; remaining: number; period: number } | { error: string } | null>(null);
  useEffect(() => {
    let cfg: ReturnType<typeof parseTotp>;
    try {
      cfg = parseTotp(secret);
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- show invalid secret
      setState({ error: "invalid" });
      return;
    }
    let alive = true;
    const tick = async () => {
      const r = await totpCode(cfg);
      if (alive) setState({ ...r, period: cfg.period });
    };
    void tick();
    const iv = setInterval(tick, 1000);
    return () => {
      alive = false;
      clearInterval(iv);
    };
  }, [secret]);
  if (!state) return <span className="text-muted-foreground">…</span>;
  if ("error" in state) return <span className="text-destructive">{t.vault.invalidTotp}</span>;
  const pct = (state.remaining / state.period) * 100;
  return (
    <span className="inline-flex items-center gap-2">
      <span className="font-mono text-lg font-semibold tracking-[0.2em] tabular">{state.code.replace(/(\d{3})(?=\d)/, "$1 ")}</span>
      <svg width="18" height="18" className="-rotate-90" aria-label={`${state.remaining}s`}>
        <circle cx="9" cy="9" r="7" fill="none" stroke="var(--muted)" strokeWidth="2.5" />
        <circle cx="9" cy="9" r="7" fill="none" stroke={state.remaining <= 5 ? "var(--destructive)" : "var(--primary)"} strokeWidth="2.5" strokeDasharray={44} strokeDashoffset={44 * (1 - pct / 100)} strokeLinecap="round" />
      </svg>
      <span className="w-6 text-xs text-muted-foreground tabular">{state.remaining}s</span>
      <CopyButton value={state.code} label={t.vault.totpCode} />
    </span>
  );
}
