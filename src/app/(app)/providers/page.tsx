import { PageHeader } from "@/components/page-header";
import { ProvidersView } from "./providers-view";
import { loadAccountRows, mediaUrl } from "@/lib/domain/view-models";

export const metadata = { title: "Anbieter" };

export default async function ProvidersPage() {
  const { snap, rows } = await loadAccountRows();
  const active = rows.filter((r) => !r.archived);
  const items = snap.providers.map((p) => ({
    provider: p,
    logo: mediaUrl(p.logo?.name),
    count: active.filter((a) => a.provider?.id === p.id).length,
    persons: [...new Set(active.filter((a) => a.provider?.id === p.id && a.person).map((a) => a.person!.name))],
  }));
  return (
    <>
      <PageHeader title="Anbieter" description={`${snap.providers.length} Dienste und Unternehmen`} />
      <ProvidersView items={items} categories={snap.categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color }))} />
    </>
  );
}
