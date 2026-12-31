"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, KeyRound, Users, Tags, Building2, CircleAlert, Settings, PanelLeftClose, PanelLeftOpen, Menu, Search, LogOut, ShieldCheck,
  Link2, Upload,
} from "lucide-react";
import { VaultProvider } from "./vault/vault-provider";
import { VaultIndicator } from "./vault/vault-indicator";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent } from "./ui/sheet";
import { Tooltip, Kbd } from "./ui/misc";
import { ThemeSwitcher } from "./theme";
import { LanguageSwitcher } from "./language-switcher";
import { useT } from "@/lib/i18n/client";
import { CommandPalette, openCommandPalette } from "./command-palette";
import { logout } from "@/app/actions/auth";

type Counts = { accounts: number; persons: number; categories: number; providers: number; incomplete: number; shares?: number };

const NAV = [
  { href: "/", label: "dashboard", icon: LayoutDashboard, count: null },
  { href: "/accounts", label: "accounts", icon: KeyRound, count: "accounts" },
  { href: "/people", label: "people", icon: Users, count: "persons" },
  { href: "/categories", label: "categories", icon: Tags, count: "categories" },
  { href: "/providers", label: "providers", icon: Building2, count: "providers" },
  { href: "/incomplete", label: "incomplete", icon: CircleAlert, count: "incomplete" },
  { href: "/shares", label: "shares", icon: Link2, count: "shares" },
] as const;

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

function NavList({ counts, collapsed, onNavigate }: { counts: Counts | null; collapsed: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const t = useT();
  const link = (href: string, label: string, Icon: React.ElementType, count?: number | null, warn?: boolean) => {
    const active = isActive(path, href);
    const el = (
      <Link
        href={href}
        onClick={onNavigate}
        className={cn(
          "group relative flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground",
          active && "bg-accent text-foreground",
          collapsed && "justify-center px-0",
        )}
      >
        {active ? <span className="absolute top-2 bottom-2 left-0 w-0.5 rounded-full bg-primary" /> : null}
        <Icon className={cn("size-[18px] shrink-0", active && "text-primary")} />
        {!collapsed ? <span className="flex-1 truncate">{label}</span> : null}
        {!collapsed && count != null && count > 0 ? (
          <span className={cn("tabular rounded-md px-1.5 text-[11px]", warn ? "bg-warning/15 text-warning" : "text-muted-foreground/80")}>{count}</span>
        ) : null}
        {collapsed && warn && count ? <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-warning" /> : null}
      </Link>
    );
    return collapsed ? <Tooltip key={href} content={label} side="right">{el}</Tooltip> : <div key={href}>{el}</div>;
  };
  return (
    <nav className="grid gap-0.5">
      {NAV.map((n) => link(n.href, t.shell.nav[n.label], n.icon, n.count && counts ? counts[n.count] : null, n.href === "/incomplete"))}
      <div className="my-2 h-px bg-border" />
      {link("/import", t.shell.nav.import, Upload)}
      {link("/settings", t.shell.nav.settings, Settings)}
    </nav>
  );
}

function Brand({ collapsed, appName }: { collapsed: boolean; appName: string }) {
  const t = useT();
  return (
    <Link href="/" className={cn("flex items-center gap-2.5 px-1", collapsed && "justify-center px-0")}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-primary to-[oklch(0.6_0.2_310)] text-white shadow-md shadow-primary/30">
        <ShieldCheck className="size-[18px]" />
      </span>
      {!collapsed ? (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold tracking-tight">{appName}</span>
          <span className="block text-[11px] text-muted-foreground">{t.shell.brandTagline}</span>
        </span>
      ) : null}
    </Link>
  );
}

export function AppShell({ children, counts, appName, username }: { children: React.ReactNode; counts: Counts | null; appName: string; username: string }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = useT();

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load preference after hydration
    setCollapsed(localStorage.getItem("fam-sidebar") === "1");
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem("fam-sidebar", c ? "0" : "1");
      return !c;
    });

  const footer = (isCollapsed: boolean) => (
    <div className={cn("grid gap-2 border-t p-3", isCollapsed && "justify-items-center")}>
      <VaultIndicator collapsed={isCollapsed} />
      {!isCollapsed ? (
        <div className="flex items-center justify-between gap-2">
          <ThemeSwitcher />
          <LanguageSwitcher />
        </div>
      ) : null}
      <form action={logout}>
        <Tooltip content={t.shell.logout} side="right">
          <button className={cn("flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-[13px] text-muted-foreground transition hover:bg-accent hover:text-foreground", isCollapsed && "w-9 justify-center px-0")}>
            <LogOut className="size-4" />
            {!isCollapsed ? <span className="flex-1 truncate text-left">{t.shell.logout} <span className="text-muted-foreground/60">· {username}</span></span> : null}
          </button>
        </Tooltip>
      </form>
    </div>
  );

  return (
    <VaultProvider>
    <div className="flex min-h-dvh">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200 lg:flex",
          collapsed ? "w-[68px]" : "w-64",
        )}
      >
        <div className={cn("flex h-14 items-center justify-between px-3", collapsed && "justify-center")}>
          <Brand collapsed={collapsed} appName={appName} />
        </div>
        <div className="px-3 pb-3">
          <button
            onClick={openCommandPalette}
            className={cn(
              "flex h-9 w-full items-center gap-2 rounded-lg border bg-card/40 px-2.5 text-[13px] text-muted-foreground transition hover:border-primary/30 hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
          >
            <Search className="size-4" />
            {!collapsed ? (
              <>
                <span className="flex-1 text-left">{t.shell.searchPlaceholder}</span>
                <Kbd>⌘K</Kbd>
              </>
            ) : null}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 scrollbar-thin">
          <NavList counts={counts} collapsed={collapsed} />
        </div>
        {footer(collapsed)}
        <button
          onClick={toggle}
          aria-label={collapsed ? t.shell.expandSidebar : t.shell.collapseSidebar}
          className="absolute top-4 -right-3 grid size-6 place-items-center rounded-full border bg-card text-muted-foreground shadow-sm transition hover:text-foreground"
        >
          {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
        </button>
      </aside>

      {/* Mobile Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent>
          <div className="flex h-14 items-center px-4">
            <Brand collapsed={false} appName={appName} />
          </div>
          <div className="flex-1 overflow-y-auto px-3">
            <NavList counts={counts} collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </div>
          {footer(false)}
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur-lg lg:hidden">
          <button onClick={() => setMobileOpen(true)} className="grid size-9 place-items-center rounded-lg hover:bg-accent" aria-label={t.shell.openMenu}>
            <Menu className="size-5" />
          </button>
          <Brand collapsed={false} appName={appName} />
          <button onClick={openCommandPalette} className="ml-auto grid size-9 place-items-center rounded-lg hover:bg-accent" aria-label={t.common.search}>
            <Search className="size-5" />
          </button>
        </header>
        <main className="relative flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-grid opacity-60" />
          <div className="relative mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</div>
        </main>
      </div>
      <CommandPalette />
    </div>
    </VaultProvider>
  );
}
