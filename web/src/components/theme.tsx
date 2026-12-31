import { Moon, Sun, Monitor } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

type Theme = "light" | "dark" | "system";
const ThemeContext = createContext<{ theme: Theme; setTheme: (t: Theme) => void }>({ theme: "dark", setTheme: () => {} });

function readTheme(): Theme {
  try {
    const t = localStorage.getItem("theme");
    return t === "light" || t === "dark" || t === "system" ? t : "dark";
  } catch {
    return "dark";
  }
}

function apply(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

/** Minimal theme provider (no inline scripts – the initial class is set by /theme-init.js). */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  useEffect(() => {
    apply(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);
  const setTheme = useCallback((t: Theme) => {
    try {
      localStorage.setItem("theme", t);
    } catch {
      /* storage unavailable */
    }
    setThemeState(t);
  }, []);
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  const t = useT();
  const opts: { v: Theme; icon: typeof Sun; l: string }[] = [
    { v: "light", icon: Sun, l: t.shell.theme.light },
    { v: "dark", icon: Moon, l: t.shell.theme.dark },
    { v: "system", icon: Monitor, l: t.shell.theme.system },
  ];
  return (
    <div className={cn("inline-flex rounded-lg border bg-muted/50 p-0.5", className)} role="radiogroup" aria-label={t.shell.theme.label}>
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={theme === o.v}
          aria-label={o.l}
          title={o.l}
          onClick={() => setTheme(o.v)}
          className={cn("grid size-7 place-items-center rounded-md text-muted-foreground transition", theme === o.v && "bg-card text-foreground shadow-sm")}
        >
          <o.icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}
