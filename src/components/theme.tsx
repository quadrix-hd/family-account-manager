"use client";
import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { Moon, Sun, Monitor } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

export function ThemeProvider({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <NextThemes attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange nonce={nonce}>
      {children}
    </NextThemes>
  );
}

const subscribe = () => () => {};
export function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const opts = [
    { v: "light", icon: Sun, l: "Hell" },
    { v: "dark", icon: Moon, l: "Dunkel" },
    { v: "system", icon: Monitor, l: "System" },
  ];
  return (
    <div className={cn("inline-flex rounded-lg border bg-muted/50 p-0.5", className)} role="radiogroup" aria-label="Theme">
      {opts.map((o) => (
        <button
          key={o.v}
          role="radio"
          aria-checked={mounted && theme === o.v}
          aria-label={o.l}
          title={o.l}
          onClick={() => setTheme(o.v)}
          className={cn(
            "grid size-7 place-items-center rounded-md text-muted-foreground transition",
            mounted && theme === o.v && "bg-card text-foreground shadow-sm",
          )}
        >
          <o.icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
