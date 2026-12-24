"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Languages } from "lucide-react";
import { setLocale } from "@/app/actions/locale";
import { LOCALES, LOCALE_NAMES } from "@/lib/i18n/config";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Compact DE/EN toggle. `variant="full"` shows the language names (settings page). */
export function LanguageSwitcher({ variant = "compact", className }: { variant?: "compact" | "full"; className?: string }) {
  const locale = useLocale();
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const choose = (l: string) => {
    if (l === locale) return;
    start(async () => {
      await setLocale(l);
      router.refresh();
    });
  };
  return (
    <div
      role="radiogroup"
      aria-label={t.common.language}
      className={cn("inline-flex items-center gap-0.5 rounded-lg border bg-card p-0.5", pending && "opacity-60", className)}
    >
      {variant === "compact" ? <Languages className="mx-1 size-3.5 text-muted-foreground" aria-hidden /> : null}
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={l === locale}
          onClick={() => choose(l)}
          disabled={pending}
          className={cn(
            "rounded-md px-2 py-1 text-xs font-medium transition-colors",
            l === locale ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {variant === "full" ? LOCALE_NAMES[l] : l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
