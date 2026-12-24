import { PageHeader } from "@/components/page-header";
import { CategoriesGrid } from "./categories-grid";
import { loadAccountRows } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.categories.title };
}

export default async function CategoriesPage() {
  const [{ snap, rows }, t] = await Promise.all([loadAccountRows(), getT()]);
  const active = rows.filter((r) => !r.archived);
  const items = snap.categories.map((c) => ({
    category: c,
    count: active.filter((a) => a.category?.id === c.id).length,
    providers: snap.providers.filter((p) => p.category?.id === c.id).length,
  }));
  return (
    <>
      <PageHeader title={t.categories.title} description={t.categories.description} />
      <CategoriesGrid items={items} />
    </>
  );
}
