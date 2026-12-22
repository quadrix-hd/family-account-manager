import { PageHeader } from "@/components/page-header";
import { CategoriesGrid } from "./categories-grid";
import { loadAccountRows } from "@/lib/domain/view-models";

export const metadata = { title: "Kategorien" };

export default async function CategoriesPage() {
  const { snap, rows } = await loadAccountRows();
  const active = rows.filter((r) => !r.archived);
  const items = snap.categories.map((c) => ({
    category: c,
    count: active.filter((a) => a.category?.id === c.id).length,
    providers: snap.providers.filter((p) => p.category?.id === c.id).length,
  }));
  return (
    <>
      <PageHeader title="Kategorien" description="Gruppierung von Anbietern und Accounts" />
      <CategoriesGrid items={items} />
    </>
  );
}
