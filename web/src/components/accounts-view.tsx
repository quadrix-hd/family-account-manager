import { Link, useNavigate, useSearchParams } from "react-router";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ArrowDown, ArrowUp, ArrowUpDown, Archive, ArchiveRestore, Copy, ExternalLink, LayoutGrid, List, MoreHorizontal, Pencil, Search,
  SlidersHorizontal, Trash2, X, KeyRound, UserRound, Tags, CircleDot, ShieldCheck, ChevronLeft, ChevronRight, Building2, Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { relativeTime } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";
import { optionLabel } from "@/lib/i18n/dictionary";
import { matches } from "@/lib/domain/search";
import { ISSUE_KEYS } from "@/lib/domain/completeness";
import { ACCOUNT_STATUS, PASSWORD_STATUS, TWO_FACTOR_STATUS } from "@/lib/options";
import type { AccountRow, LookupOptions } from "@/lib/domain/view-models";
import { api, type BulkPatch } from "@/lib/api";
import { useData } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { Button } from "./ui/button";
import { Input, NativeSelect } from "./ui/input";
import { Checkbox, Tooltip } from "./ui/misc";
import { Badge } from "./ui/badge";
import { ConfirmDialog } from "./ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub,
  DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { AccountIcon, ScoreRing } from "./account-bits";
import { AccountStatusBadge, PasswordStatusBadge, TwoFactorBadge } from "./status-badge";
import { EntityAvatar } from "./entity-avatar";
import { CategoryIcon } from "./category-icon";
import { EmptyState } from "./page-header";
import { CopyButton } from "./copy-button";

type Filters = {
  q: string; person: string; category: string; provider: string; status: string; pw: string; tfa: string;
  issue: string; archived: string; sort: string; dir: string; view: string; page: number; size: number;
};
const DEFAULTS: Filters = {
  q: "", person: "", category: "", provider: "", status: "", pw: "", tfa: "", issue: "", archived: "",
  sort: "name", dir: "asc", view: "table", page: 1, size: 25,
};
const FILTER_KEYS = ["person", "category", "provider", "status", "pw", "tfa", "issue"] as const;

function readFilters(init: Record<string, string | undefined>): Filters {
  const f = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS) as (keyof Filters)[]) {
    const v = init[k];
    if (v === undefined) continue;
    if (k === "page" || k === "size") (f[k] as number) = Math.max(1, Number(v) || DEFAULTS[k]);
    else (f[k] as string) = v;
  }
  if (init.sort === "updated" && !init.dir) f.dir = "desc";
  return f;
}

export function AccountsView({
  rows,
  lookups,
  initial = {},
  fixed = {},
  syncUrl = true,
  compactHeader = false,
}: {
  rows: AccountRow[];
  lookups: LookupOptions;
  initial?: Record<string, string | undefined>;
  /** Fixed filters (e.g. on a person page) – hidden from the UI */
  fixed?: Partial<Pick<Filters, "person" | "category" | "provider">>;
  syncUrl?: boolean;
  compactHeader?: boolean;
}) {
  const navigate = useNavigate();
  const { refresh } = useData();
  const [, setSearchParams] = useSearchParams();
  const t = useT();
  const locale = useLocale();
  const L = t.accounts;
  const [f, setF] = useState<Filters>(() => ({ ...readFilters(initial), ...fixed }));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState<number[] | null>(null);
  const [showFilters, setShowFilters] = useState(() => FILTER_KEYS.some((k) => initial[k]));

  // Remember the view (table/cards)
  useEffect(() => {
    const v = localStorage.getItem("fam-accounts-view") ?? (window.matchMedia("(max-width: 767px)").matches ? "cards" : null);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load preference after hydration
    if (v && !initial.view) setF((p) => ({ ...p, view: v }));
  }, [initial.view]);

  // Mirror filters into the URL (shareable, back button). Only write when the query string
  // actually changes – otherwise every replace re-renders (infinite loop).
  const fixedKeys = Object.keys(fixed).join(",");
  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    const skip = fixedKeys.split(",");
    for (const [k, v] of Object.entries(f)) {
      if (skip.includes(k) || k === "view") continue;
      if (String(v) !== String(DEFAULTS[k as keyof Filters])) sp.set(k, String(v));
    }
    return sp.toString();
  }, [f, fixedKeys]);
  useEffect(() => {
    if (!syncUrl) return;
    const target = queryString ? `?${queryString}` : "";
    if (window.location.search !== target) setSearchParams(new URLSearchParams(queryString), { replace: true, preventScrollReset: true });
  }, [queryString, syncUrl, setSearchParams]);

  const set = (patch: Partial<Filters>) => setF((p) => ({ ...p, page: 1, ...patch }));

  const filtered = useMemo(() => {
    const out = rows.filter((a) => {
      if (f.archived === "1" ? !a.archived : a.archived) return false;
      if (f.person && (f.person === "none" ? a.person : String(a.person?.id) !== f.person)) return false;
      if (f.category && (f.category === "none" ? a.category : String(a.category?.id) !== f.category)) return false;
      if (f.provider && (f.provider === "none" ? a.provider : String(a.provider?.id) !== f.provider)) return false;
      if (f.status && (a.accountStatus ?? "") !== (f.status === "none" ? "" : f.status)) return false;
      if (f.pw && (a.passwordStatus ?? "") !== (f.pw === "none" ? "" : f.pw)) return false;
      if (f.tfa && (a.twoFactorStatus ?? "") !== (f.tfa === "none" ? "" : f.tfa)) return false;
      if (f.issue === "any" && !a.issues.length) return false;
      if (f.issue === "complete" && a.issues.length) return false;
      if (f.issue && !["any", "complete"].includes(f.issue) && !a.issues.includes(f.issue as never)) return false;
      if (f.q && !matches([a.name, a.provider?.name, a.username, a.loginEmail, a.person?.name, a.category?.name, a.customerNumber, a.notes], f.q))
        return false;
      return true;
    });
    const dir = f.dir === "desc" ? -1 : 1;
    const key = (a: AccountRow): string | number => {
      switch (f.sort) {
        case "provider": return a.provider?.name ?? "\uffff";
        case "person": return a.person?.name ?? "\uffff";
        case "category": return a.category?.name ?? "\uffff";
        case "login": return a.loginEmail || a.username || "\uffff";
        case "updated": return a.updatedAt ?? "";
        case "score": return a.score;
        case "status": return a.accountStatus ?? "\uffff";
        default: return a.name;
      }
    };
    return out.sort((a, b) => {
      const ka = key(a), kb = key(b);
      const c = typeof ka === "number" && typeof kb === "number" ? ka - kb : String(ka).localeCompare(String(kb), "de", { sensitivity: "base" });
      return c * dir || a.name.localeCompare(b.name, "de");
    });
  }, [rows, f]);

  const pages = Math.max(1, Math.ceil(filtered.length / f.size));
  const page = Math.min(f.page, pages);
  const pageRows = filtered.slice((page - 1) * f.size, page * f.size);
  const activeFilters = FILTER_KEYS.filter((k) => f[k] && !(k in fixed)).length;

  // Restrict the selection to visible/filtered rows
  const visibleIds = new Set(filtered.map((r) => r.id));
  const sel = [...selected].filter((id) => visibleIds.has(id));
  const allOnPage = pageRows.length > 0 && pageRows.every((r) => selected.has(r.id));
  const someOnPage = pageRows.some((r) => selected.has(r.id));

  const toggleAll = () =>
    setSelected((s) => {
      const n = new Set(s);
      if (allOnPage) pageRows.forEach((r) => n.delete(r.id));
      else pageRows.forEach((r) => n.add(r.id));
      return n;
    });
  const toggle = (id: number) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  /** Runs a mutation; `fn` resolves to the success message. */
  const run = (fn: () => Promise<string>, after?: () => void) =>
    startTransition(async () => {
      try {
        const message = await fn();
        toast.success(message || L.saved);
        setSelected(new Set());
        await refresh();
        after?.();
      } catch (e) {
        toast.error(errorMessage(t, e));
      }
    });
  const A = t.errors.actions;
  const bulk = (ids: number[], patch: BulkPatch) => run(async () => A.accountsUpdated((await api.bulkAccounts(ids, patch)).updated));
  const archive = (ids: number[], archived: boolean) =>
    run(async () => {
      const r = await api.bulkAccounts(ids, { archived });
      return archived ? A.archived(r.updated) : A.restored(r.updated);
    });
  const remove = (ids: number[]) => run(async () => A.accountsDeleted((await api.deleteAccounts(ids)).deleted));
  const duplicate = (a: AccountRow) => {
    let newId = 0;
    run(
      async () => {
        newId = (await api.duplicateAccount(a.id, `${a.name} (${A.copySuffix})`)).account.id;
        return A.copyCreated;
      },
      () => navigate(`/accounts/${newId}/edit`),
    );
  };

  const sortBy = (key: string) =>
    setF((p) => ({ ...p, sort: key, dir: p.sort === key ? (p.dir === "asc" ? "desc" : "asc") : key === "updated" || key === "score" ? "desc" : "asc" }));

  const sortHead = (k: string, children: React.ReactNode, className?: string) => (
    <th className={cn("px-3 py-2.5 text-left font-medium", className)}>
      <button onClick={() => sortBy(k)} className="inline-flex items-center gap-1 rounded hover:text-foreground">
        {children}
        {f.sort === k ? (f.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-40" />}
      </button>
    </th>
  );

  const rowMenu = (a: AccountRow) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={L.actions} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem asChild><Link to={`/accounts/${a.id}`}><KeyRound />{L.openDetails}</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to={`/accounts/${a.id}/edit`}><Pencil />{t.common.edit}</Link></DropdownMenuItem>
        {a.effectiveLoginUrl ? (
          <DropdownMenuItem asChild>
            <a href={a.effectiveLoginUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />{L.openLoginPage}</a>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => duplicate(a)}>
          <Copy />{L.duplicate}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => archive([a.id], !a.archived)}>
          {a.archived ? <><ArchiveRestore />{L.restore}</> : <><Archive />{L.archive}</>}
        </DropdownMenuItem>
        <DropdownMenuItem destructive onSelect={() => setConfirmDelete([a.id])}><Trash2 />{t.common.delete}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const filterSelect = (key: (typeof FILTER_KEYS)[number], label: string, options: { v: string; l: string }[], allowNone = true) =>
    key in fixed ? null : (
      <NativeSelect
        aria-label={label}
        value={f[key]}
        onChange={(e) => set({ [key]: e.target.value } as Partial<Filters>)}
        className={cn("h-8 w-auto min-w-36 text-[13px]", f[key] && "border-primary/50 bg-primary/5 text-foreground")}
      >
        <option value="">{L.filterAll(label)}</option>
        {allowNone ? <option value="none">{L.filterNone(label)}</option> : null}
        {options.map((o) => (
          <option key={o.v} value={o.v}>{o.l}</option>
        ))}
      </NativeSelect>
    );

  return (
    <div className="grid gap-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={f.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder={L.searchPlaceholder}
              className="h-9 pl-9"
              aria-label={L.searchLabel}
            />
            {f.q ? (
              <button onClick={() => set({ q: "" })} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label={L.clearSearch}>
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
          <Button variant={showFilters || activeFilters ? "secondary" : "outline"} onClick={() => setShowFilters((s) => !s)}>
            <SlidersHorizontal />
            {L.filter}
            {activeFilters ? <span className="rounded bg-primary px-1.5 text-[11px] text-primary-foreground">{activeFilters}</span> : null}
          </Button>
          <div className="inline-flex rounded-md border bg-card/40 p-0.5">
            {[
              { v: "table", icon: List, l: L.viewTable },
              { v: "cards", icon: LayoutGrid, l: L.viewCards },
            ].map((o) => (
              <Tooltip key={o.v} content={o.l}>
                <button
                  onClick={() => {
                    localStorage.setItem("fam-accounts-view", o.v);
                    setF((p) => ({ ...p, view: o.v }));
                  }}
                  className={cn("grid size-8 place-items-center rounded text-muted-foreground transition", f.view === o.v && "bg-accent text-foreground")}
                  aria-label={o.l}
                >
                  <o.icon className="size-4" />
                </button>
              </Tooltip>
            ))}
          </div>
          {!compactHeader ? (
            <Button asChild>
              <Link to={`/accounts/new${fixed.person ? `?person=${fixed.person}` : ""}`}><Plus />{L.new}</Link>
            </Button>
          ) : null}
        </div>

        {showFilters ? (
          <div className="flex animate-fade-in flex-wrap items-center gap-2 rounded-lg border bg-card/40 p-2">
            {filterSelect("person", L.person, lookups.persons.map((p) => ({ v: String(p.id), l: p.name })))}
            {filterSelect("category", L.category, lookups.categories.map((c) => ({ v: String(c.id), l: c.name })))}
            {filterSelect("provider", L.provider, lookups.providers.map((p) => ({ v: String(p.id), l: p.name })))}
            {filterSelect("status", L.status, ACCOUNT_STATUS.map((s) => ({ v: s, l: optionLabel(t, "accountStatus", s) })))}
            {filterSelect("pw", L.password, PASSWORD_STATUS.map((s) => ({ v: s, l: optionLabel(t, "passwordStatus", s) })))}
            {filterSelect("tfa", L.twoFactor, TWO_FACTOR_STATUS.map((s) => ({ v: s, l: optionLabel(t, "twoFactorStatus", s) })))}
            {filterSelect(
              "issue",
              L.completeness,
              [{ v: "any", l: L.incompleteAny }, { v: "complete", l: L.complete }, ...ISSUE_KEYS.map((k) => ({ v: k, l: L.issues[k] }))],
              false,
            )}
            <label className="ml-1 flex items-center gap-2 text-[13px] text-muted-foreground">
              <Checkbox checked={f.archived === "1"} onCheckedChange={(c) => set({ archived: c ? "1" : "" })} />
              {L.showArchive}
            </label>
            {activeFilters || f.archived ? (
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={() => set(Object.fromEntries([...FILTER_KEYS.filter((k) => !(k in fixed)).map((k) => [k, ""]), ["archived", ""]]))}
              >
                <X />{L.reset}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Bulk bar */}
      {sel.length ? (
        <div className="sticky top-16 z-20 flex animate-slide-up flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-popover/95 px-3 py-2 shadow-lg backdrop-blur lg:top-3">
          <span className="text-sm font-medium">{L.selected(sel.length)}</span>
          <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setSelected(new Set())}>{L.clearSelection}</button>
          {sel.length < filtered.length ? (
            <button className="text-xs text-primary hover:underline" onClick={() => setSelected(new Set(filtered.map((r) => r.id)))}>
              {L.selectAllN(filtered.length)}
            </button>
          ) : null}
          <div className="ml-auto flex flex-wrap gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={pending}><Pencil />{L.assignStatus}</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><UserRound />{L.person}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {lookups.persons.map((p) => (
                      <DropdownMenuItem key={p.id} onSelect={() => bulk(sel, { personId: p.id })}>{p.name}</DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => bulk(sel, { personId: null })}>{L.noPerson}</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><Tags />{L.category}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {lookups.categories.map((c) => (
                      <DropdownMenuItem key={c.id} onSelect={() => bulk(sel, { categoryId: c.id })}>{c.name}</DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => bulk(sel, { categoryId: null })}>{L.noCategory}</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><Building2 />{L.provider}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {lookups.providers.map((p) => (
                      <DropdownMenuItem key={p.id} onSelect={() => bulk(sel, { providerId: p.id } as BulkPatch)}>{p.name}</DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => bulk(sel, { providerId: null } as BulkPatch)}>{L.noProvider}</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSeparator />
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><CircleDot />{L.accountStatus}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {ACCOUNT_STATUS.map((s) => (
                      <DropdownMenuItem key={s} onSelect={() => bulk(sel, { accountStatus: s })}>{optionLabel(t, "accountStatus", s)}</DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><KeyRound />{L.passwordStatus}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {PASSWORD_STATUS.map((s) => (
                      <DropdownMenuItem key={s} onSelect={() => bulk(sel, { passwordStatus: s })}>{optionLabel(t, "passwordStatus", s)}</DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><ShieldCheck />{L.twoFactorStatus}</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {TWO_FACTOR_STATUS.map((s) => (
                      <DropdownMenuItem key={s} onSelect={() => bulk(sel, { twoFactorStatus: s })}>{optionLabel(t, "twoFactorStatus", s)}</DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" size="sm" disabled={pending} onClick={() => archive(sel, f.archived !== "1")}>
              {f.archived === "1" ? <><ArchiveRestore />{L.restore}</> : <><Archive />{L.archive}</>}
            </Button>
            <Button variant="outline" size="sm" disabled={pending} className="text-destructive" onClick={() => setConfirmDelete(sel)}>
              <Trash2 />{t.common.delete}
            </Button>
          </div>
        </div>
      ) : null}

      {/* Content */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={rows.length ? Search : KeyRound}
          title={rows.length ? L.emptyFilteredTitle : L.emptyTitle}
          description={rows.length ? L.emptyFilteredDescription : L.emptyDescription}
          action={
            rows.length ? (
              <Button variant="outline" onClick={() => setF({ ...DEFAULTS, view: f.view, ...fixed })}>{L.resetFilters}</Button>
            ) : (
              <Button asChild><Link to="/accounts/new"><Plus />{L.createAccount}</Link></Button>
            )
          }
        />
      ) : f.view === "cards" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pageRows.map((a, i) => (
            <div
              key={a.id}
              style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}
              onClick={() => navigate(`/accounts/${a.id}`)}
              className={cn(
                "group relative animate-slide-up cursor-pointer rounded-xl border bg-card p-4 transition hover:border-primary/30 hover:shadow-lg hover:shadow-primary/5",
                selected.has(a.id) && "border-primary/50 ring-1 ring-primary/30",
              )}
            >
              <div className="flex items-start gap-3">
                <AccountIcon a={a} size="lg" />
                <div className="min-w-0 flex-1">
                  <Link to={`/accounts/${a.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:text-primary">{a.name}</Link>
                  <div className="truncate text-xs text-muted-foreground">{a.provider?.name ?? L.noProvider}{a.category ? ` · ${a.category.name}` : ""}</div>
                </div>
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <Checkbox checked={selected.has(a.id)} onCheckedChange={() => toggle(a.id)} aria-label={L.select} className="md:opacity-0 md:group-hover:opacity-100 data-[state=checked]:opacity-100" />
                  {rowMenu(a)}
                </div>
              </div>
              <div className="mt-4 grid gap-1.5 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{L.login}</span>
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate">{a.loginEmail || a.username || <span className="text-warning">{L.unknown}</span>}</span>
                    <CopyButton value={a.loginEmail || a.username} label={L.login} />
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">{L.person}</span>
                  <span className="flex items-center gap-1.5 truncate">
                    {a.person ? <><EntityAvatar name={a.person.name} src={a.personAvatar} size="xs" />{a.person.name}</> : <span className="text-warning">{L.unknown}</span>}
                  </span>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t pt-3">
                <AccountStatusBadge value={a.accountStatus} />
                <PasswordStatusBadge value={a.passwordStatus} short />
                <TwoFactorBadge value={a.twoFactorStatus} />
                <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground"><ScoreRing score={a.score} size={20} />{a.score}%</span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b bg-muted/30 text-[12px] text-muted-foreground">
                <tr>
                  <th className="w-10 py-2.5 pl-4">
                    <Checkbox checked={allOnPage ? true : someOnPage ? "indeterminate" : false} onCheckedChange={toggleAll} aria-label={L.selectAll} />
                  </th>
                  {sortHead("name", L.colAccount)}
                  {sortHead("login", L.login)}
                  {"person" in fixed ? null : sortHead("person", L.person)}
                  {sortHead("category", L.category, "hidden 2xl:table-cell")}
                  {sortHead("status", L.status)}
                  <th className="px-3 py-2.5 text-left font-medium">{L.colSecurity}</th>
                  {sortHead("score", L.colCompleteness)}
                  {sortHead("updated", L.colUpdated, "hidden xl:table-cell")}
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageRows.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => navigate(`/accounts/${a.id}`)}
                    className={cn("group cursor-pointer transition-colors hover:bg-accent/40", selected.has(a.id) && "bg-primary/5")}
                  >
                    <td className="py-2.5 pl-4" onClick={(e) => e.stopPropagation()}>
                      <Checkbox checked={selected.has(a.id)} onCheckedChange={() => toggle(a.id)} aria-label={L.selectRow(a.name)} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-3">
                        <AccountIcon a={a} size="sm" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 truncate font-medium">
                            <Link to={`/accounts/${a.id}`} onClick={(e) => e.stopPropagation()} className="truncate hover:text-primary focus-visible:underline">{a.name}</Link>
                            {a.archived ? <Badge tone="muted">{L.archived}</Badge> : null}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">{a.provider?.name ?? "–"}</div>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-52 px-3 py-2.5">
                      <div className="flex items-center gap-1">
                        <span className={cn("truncate", !(a.loginEmail || a.username) && "text-warning")}>{a.loginEmail || a.username || L.unknown}</span>
                        <span className="opacity-0 group-hover:opacity-100" onClick={(e) => e.stopPropagation()}>
                          <CopyButton value={a.loginEmail || a.username} label={L.login} />
                        </span>
                      </div>
                      {a.loginEmail && a.username && a.username !== a.loginEmail ? <div className="truncate text-xs text-muted-foreground">{a.username}</div> : null}
                    </td>
                    {"person" in fixed ? null : (
                      <td className="px-3 py-2.5">
                        {a.person ? (
                          <span className="flex items-center gap-2"><EntityAvatar name={a.person.name} src={a.personAvatar} size="xs" /><span className="truncate">{a.person.name}</span></span>
                        ) : <span className="text-warning">{L.unknown}</span>}
                      </td>
                    )}
                    <td className="hidden px-3 py-2.5 2xl:table-cell">
                      {a.category ? (
                        <span className="flex items-center gap-2"><CategoryIcon icon={a.categoryIcon} color={a.categoryColor} size="sm" /><span className="truncate">{a.category.name}</span></span>
                      ) : <span className="text-muted-foreground">–</span>}
                    </td>
                    <td className="px-3 py-2.5"><AccountStatusBadge value={a.accountStatus} /></td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1"><PasswordStatusBadge value={a.passwordStatus} short /><TwoFactorBadge value={a.twoFactorStatus} /></div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Tooltip content={a.issues.length ? a.issues.map((i) => L.issues[i]).join(" · ") : L.complete}>
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular"><ScoreRing score={a.score} size={20} />{a.score}%</span>
                      </Tooltip>
                    </td>
                    <td className="hidden px-3 py-2.5 text-xs whitespace-nowrap text-muted-foreground xl:table-cell"><span>{relativeTime(locale, a.updatedAt)}</span></td>
                    <td className="pr-3" onClick={(e) => e.stopPropagation()}>{rowMenu(a)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {filtered.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted-foreground">
          <span className="tabular">
            {L.range((page - 1) * f.size + 1, Math.min(page * f.size, filtered.length), filtered.length)}
            {filtered.length !== rows.filter((r) => (f.archived === "1" ? r.archived : !r.archived)).length ? L.filtered : ""}
          </span>
          <div className="flex items-center gap-2">
            <NativeSelect value={f.size} onChange={(e) => set({ size: Number(e.target.value) })} className="h-8 w-auto text-[13px]" aria-label={L.perPageLabel}>
              {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{L.perPage(n)}</option>)}
            </NativeSelect>
            <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => setF((p) => ({ ...p, page: page - 1 }))} aria-label={L.prevPage}><ChevronLeft /></Button>
            <span className="tabular min-w-16 text-center">{L.pageOf(page, pages)}</span>
            <Button variant="outline" size="icon-sm" disabled={page >= pages} onClick={() => setF((p) => ({ ...p, page: page + 1 }))} aria-label={L.nextPage}><ChevronRight /></Button>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title={confirmDelete && confirmDelete.length > 1 ? L.deleteManyTitle(confirmDelete.length) : L.deleteOneTitle}
        description={L.deleteDescription}
        onConfirm={() => {
          const ids = confirmDelete ?? [];
          setConfirmDelete(null);
          remove(ids);
        }}
      />
    </div>
  );
}
