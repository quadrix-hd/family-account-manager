"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Dialog as D } from "radix-ui";
import {
  LayoutDashboard, KeyRound, Users, Tags, Building2, CircleAlert, Settings, Plus, UserPlus, Search, Loader2, CornerDownLeft, Link2, Upload,
} from "lucide-react";
import { EntityAvatar } from "./entity-avatar";
import { CategoryIcon } from "./category-icon";
import { Kbd } from "./ui/misc";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/dictionary";

type Results = {
  accounts: { id: number; name: string; sub: string; provider: string }[];
  persons: { id: number; name: string; sub: string; avatar: string | null }[];
  providers: { id: number; name: string; sub: string }[];
  categories: { id: number; name: string; icon: string; color: string }[];
};
const EMPTY: Results = { accounts: [], persons: [], providers: [], categories: [] };

const NAV: { href: string; label: (t: Messages) => string; icon: React.ElementType }[] = [
  { href: "/", label: (t) => t.shell.nav.dashboard, icon: LayoutDashboard },
  { href: "/accounts", label: (t) => t.shell.nav.accounts, icon: KeyRound },
  { href: "/people", label: (t) => t.shell.nav.people, icon: Users },
  { href: "/categories", label: (t) => t.shell.nav.categories, icon: Tags },
  { href: "/providers", label: (t) => t.shell.nav.providers, icon: Building2 },
  { href: "/incomplete", label: (t) => t.search.incompleteAccounts, icon: CircleAlert },
  { href: "/shares", label: (t) => t.shell.nav.shares, icon: Link2 },
  { href: "/import", label: (t) => t.shell.nav.import, icon: Upload },
  { href: "/settings", label: (t) => t.shell.nav.settings, icon: Settings },
];

/** Open via Ctrl/Cmd+K or the "open-command-palette" event */
export function openCommandPalette() {
  window.dispatchEvent(new Event("open-command-palette"));
}

export function CommandPalette() {
  const router = useRouter();
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Results>(EMPTY);
  const [loading, setLoading] = useState(false);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-command-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (!term) return;
    const t = setTimeout(async () => {
      ctrl.current?.abort();
      ctrl.current = new AbortController();
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.current.signal });
        if (r.ok) setRes(await r.json());
      } catch {
        /* aborted */
      } finally {
        setLoading(false);
      }
    }, 140);
    return () => clearTimeout(t);
  }, [q]);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      setQ("");
      setRes(EMPTY);
      router.push(href);
    },
    [router],
  );

  const term = q.trim();
  const shown = term ? res : EMPTY;
  const total = shown.accounts.length + shown.persons.length + shown.providers.length + shown.categories.length;
  const group = "px-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:uppercase";
  const item = "flex cursor-default items-center gap-3 rounded-lg px-2.5 py-2 text-sm outline-none data-[selected=true]:bg-accent [&>svg]:size-4 [&>svg]:text-muted-foreground";

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <D.Content className="fixed top-[12vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-2xl shadow-black/40 data-[state=open]:animate-slide-up">
          <D.Title className="sr-only">{tr.search.title}</D.Title>
          <Command shouldFilter={false} loop>
            <div className="flex items-center gap-2.5 border-b px-4">
              {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Search className="size-4 text-muted-foreground" />}
              <Command.Input
                value={q}
                onValueChange={(v) => {
                  setQ(v);
                  if (!v.trim()) setRes(EMPTY);
                }}
                placeholder={tr.search.placeholder}
                className="h-13 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/70"
              />
              <Kbd>ESC</Kbd>
            </div>
            <Command.List className="max-h-[min(60vh,440px)] overflow-y-auto scrollbar-thin pb-2">
              {term && !loading && total === 0 ? (
                <Command.Empty className="py-12 text-center text-sm text-muted-foreground">{tr.search.noResults(term)}</Command.Empty>
              ) : null}

              {!term ? (
                <>
                  <Command.Group heading={tr.search.actions} className={group}>
                    <Command.Item className={item} onSelect={() => go("/accounts/new")}><Plus />{tr.search.newAccount}</Command.Item>
                    <Command.Item className={item} onSelect={() => go("/people?new=1")}><UserPlus />{tr.search.newPerson}</Command.Item>
                  </Command.Group>
                  <Command.Group heading={tr.search.navigation} className={group}>
                    {NAV.map((n) => (
                      <Command.Item key={n.href} className={item} onSelect={() => go(n.href)}>
                        <n.icon />
                        {n.label(tr)}
                      </Command.Item>
                    ))}
                  </Command.Group>
                </>
              ) : null}

              {shown.accounts.length ? (
                <Command.Group heading={tr.search.groups.accounts} className={group}>
                  {shown.accounts.map((a) => (
                    <Command.Item key={`a${a.id}`} value={`a${a.id}`} className={item} onSelect={() => go(`/accounts/${a.id}`)}>
                      <EntityAvatar name={a.provider || a.name} size="sm" shape="square" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{a.name}</div>
                        {a.sub ? <div className="truncate text-xs text-muted-foreground">{a.sub}</div> : null}
                      </div>
                      <CornerDownLeft className="size-3.5 opacity-0 [[data-selected=true]_&]:opacity-60" />
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              {shown.persons.length ? (
                <Command.Group heading={tr.search.groups.persons} className={group}>
                  {shown.persons.map((p) => (
                    <Command.Item key={`p${p.id}`} value={`p${p.id}`} className={item} onSelect={() => go(`/people/${p.id}`)}>
                      <EntityAvatar name={p.name} src={p.avatar} size="sm" />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-xs text-muted-foreground">{p.sub}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              {shown.providers.length ? (
                <Command.Group heading={tr.search.groups.providers} className={group}>
                  {shown.providers.map((p) => (
                    <Command.Item key={`v${p.id}`} value={`v${p.id}`} className={item} onSelect={() => go(`/accounts?provider=${p.id}`)}>
                      <EntityAvatar name={p.name} size="sm" shape="square" />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-xs text-muted-foreground">{p.sub}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
              {shown.categories.length ? (
                <Command.Group heading={tr.search.groups.categories} className={group}>
                  {shown.categories.map((c) => (
                    <Command.Item key={`c${c.id}`} value={`c${c.id}`} className={item} onSelect={() => go(`/accounts?category=${c.id}`)}>
                      <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                      <span className="flex-1 truncate">{c.name}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              ) : null}
            </Command.List>
            <div className="flex items-center gap-3 border-t px-4 py-2 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> {tr.search.hintNavigate}</span>
              <span className="flex items-center gap-1"><Kbd>↵</Kbd> {tr.search.hintOpen}</span>
              {term && total > 0 ? (
                <button className="ml-auto hover:text-foreground" onClick={() => go(`/accounts?q=${encodeURIComponent(term)}`)}>
                  {tr.search.allResults}
                </button>
              ) : null}
            </div>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
