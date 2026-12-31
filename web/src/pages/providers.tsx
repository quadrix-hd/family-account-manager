import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Building2, ExternalLink, Pencil, Plus, Search } from "lucide-react";
import type { Provider } from "@/lib/types";
import { matches } from "@/lib/domain/search";
import { hostname, safeHref } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { EntityAvatar } from "@/components/entity-avatar";
import { CategoryIcon } from "@/components/category-icon";
import { EmptyState, PageHeader } from "@/components/page-header";
import { ProviderDialog } from "@/components/entity-dialogs";
import { useT } from "@/lib/i18n/client";
import { useAccountRows } from "@/lib/domain/view-models";
import { useTitle } from "@/lib/use-title";

type Item = { provider: Provider; logo: string | null; count: number; persons: string[] };

export default function ProvidersPage() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [edit, setEdit] = useState<Item | null | undefined>(undefined);
  const m = useT().providers;
  useTitle(m.title);
  const { snap, rows, ready } = useAccountRows();
  const categories = useMemo(() => snap.categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color })), [snap]);
  const catById = new Map(categories.map((c) => [c.id, c]));
  const items = useMemo<Item[]>(() => {
    const active = rows.filter((r) => !r.archived);
    return snap.providers.map((p) => ({
      provider: p,
      logo: p.logo?.url ?? null,
      count: active.filter((a) => a.provider?.id === p.id).length,
      persons: [...new Set(active.filter((a) => a.provider?.id === p.id && a.person).map((a) => a.person!.name))],
    }));
  }, [snap, rows]);
  const list = useMemo(
    () =>
      items.filter(
        (i) =>
          matches([i.provider.name, i.provider.website, i.provider.description, i.provider.category?.name], q) &&
          (!cat || (cat === "none" ? !i.provider.category : String(i.provider.category?.id) === cat)),
      ),
    [items, q, cat],
  );
  if (!ready) return null;
  return (
    <>
      <PageHeader title={m.title} description={m.description(snap.providers.length)} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.searchPlaceholder} className="pl-9" />
        </div>
        <NativeSelect value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto min-w-44" aria-label={m.category}>
          <option value="">{m.allCategories}</option>
          <option value="none">{m.noCategory}</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
        <Button onClick={() => setEdit(null)}><Plus />{m.addButton}</Button>
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Building2} title={items.length ? m.noResults : m.emptyTitle} description={items.length ? undefined : m.emptyDescription} action={items.length ? undefined : <Button onClick={() => setEdit(null)}><Plus />{m.addProvider}</Button>} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b bg-muted/30 text-left text-[12px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">{m.columns.provider}</th>
                  <th className="px-3 py-2.5 font-medium">{m.columns.category}</th>
                  <th className="px-3 py-2.5 font-medium">{m.columns.website}</th>
                  <th className="px-3 py-2.5 font-medium">{m.columns.accounts}</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((it) => {
                  const p = it.provider;
                  const c = p.category ? catById.get(p.category.id) : undefined;
                  return (
                    <tr key={p.id} className="group transition-colors hover:bg-accent/40">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <EntityAvatar name={p.name} src={it.logo} size="sm" shape="square" />
                          <div className="min-w-0">
                            <div className="font-medium">{p.name}</div>
                            {p.description ? <div className="max-w-72 truncate text-xs text-muted-foreground">{p.description}</div> : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {c ? <span className="flex items-center gap-2"><CategoryIcon icon={c.icon} color={c.color} size="sm" />{c.name}</span> : <span className="text-muted-foreground">–</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="grid gap-0.5 text-[13px]">
                          {safeHref(p.website) ? <a href={safeHref(p.website)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">{hostname(p.website)}<ExternalLink className="size-3" /></a> : <span className="text-muted-foreground">–</span>}
                          {p.loginUrl ? <span className="truncate text-xs text-muted-foreground">{m.loginHost(hostname(p.loginUrl))}</span> : null}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Link to={`/accounts?provider=${p.id}`} className="hover:text-primary">
                          <span className="font-medium tabular">{it.count}</span>
                          {it.persons.length ? <span className="ml-2 text-xs text-muted-foreground">{it.persons.slice(0, 3).join(", ")}{it.persons.length > 3 ? " …" : ""}</span> : null}
                        </Link>
                      </td>
                      <td className="pr-3">
                        <Button variant="ghost" size="icon-sm" onClick={() => setEdit(it)} aria-label={m.editLabel(p.name)}><Pencil /></Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {edit !== undefined ? (
        <ProviderDialog key={edit?.provider.id ?? "new"} provider={edit?.provider} logoUrl={edit?.logo} categories={categories} open onOpenChange={(o) => !o && setEdit(undefined)} />
      ) : null}
    </>
  );
}
