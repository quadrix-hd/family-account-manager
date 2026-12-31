import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Pencil, Plus, Tags } from "lucide-react";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { CategoryIcon } from "@/components/category-icon";
import { EmptyState, PageHeader } from "@/components/page-header";
import { CategoryDialog } from "@/components/entity-dialogs";
import { useT } from "@/lib/i18n/client";
import { useAccountRows } from "@/lib/domain/view-models";
import { useTitle } from "@/lib/use-title";

export default function CategoriesPage() {
  const m = useT().categories;
  useTitle(m.title);
  const { snap, rows, ready } = useAccountRows();
  const [edit, setEdit] = useState<Category | null | undefined>(undefined);
  const items = useMemo(() => {
    const active = rows.filter((r) => !r.archived);
    return snap.categories.map((c) => ({
      category: c,
      count: active.filter((a) => a.category?.id === c.id).length,
      providers: snap.providers.filter((p) => p.category?.id === c.id).length,
    }));
  }, [snap, rows]);

  if (!ready) return null;
  return (
    <>
      <PageHeader title={m.title} description={m.description} />
      <div className="mb-4 flex justify-end"><Button onClick={() => setEdit(null)}><Plus />{m.addButton}</Button></div>
      {items.length === 0 ? (
        <EmptyState icon={Tags} title={m.emptyTitle} description={m.emptyDescription} action={<Button onClick={() => setEdit(null)}><Plus />{m.addCategory}</Button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map(({ category: c, count, providers }, i) => (
            <div key={c.id} style={{ animationDelay: `${i * 25}ms` }} className="group relative animate-slide-up rounded-xl border bg-card p-4 transition hover:border-primary/30">
              <div className="flex items-start gap-3">
                <CategoryIcon icon={c.icon} color={c.color} size="lg" />
                <div className="min-w-0 flex-1">
                  <Link to={`/accounts?category=${c.id}`} className="font-medium after:absolute after:inset-0 hover:text-primary">{c.name}</Link>
                  <p className="mt-0.5 line-clamp-2 text-[13px] text-muted-foreground">{c.description || m.noDescription}</p>
                </div>
                <Button variant="ghost" size="icon-sm" className="relative z-10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => setEdit(c)} aria-label={m.editLabel(c.name)}>
                  <Pencil />
                </Button>
              </div>
              <div className="mt-4 flex gap-4 border-t pt-3 text-[13px]">
                <span><span className="font-semibold tabular">{count}</span> <span className="text-muted-foreground">{m.accounts}</span></span>
                <span><span className="font-semibold tabular">{providers}</span> <span className="text-muted-foreground">{m.providers}</span></span>
              </div>
            </div>
          ))}
        </div>
      )}
      {edit !== undefined ? <CategoryDialog key={edit?.id ?? "new"} category={edit ?? undefined} open onOpenChange={(o) => !o && setEdit(undefined)} /> : null}
    </>
  );
}
