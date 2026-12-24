import { PageHeader } from "@/components/page-header";
import { ProvidersView } from "./providers-view";
import { loadAccountRows, mediaUrl } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.providers.title };
}

export default async function ProvidersPage() {
  const [{ snap, rows }, t] = await Promise.all([loadAccountRows(), getT()]);
  const active = rows.filter((r) => !r.archived);
  const items = snap.providers.map((p) => ({
    provider: p,
    logo: mediaUrl(p.logo?.name),
    count: active.filter((a) => a.provider?.id === p.id).length,
    persons: [...new Set(active.filter((a) => a.provider?.id === p.id && a.person).map((a) => a.person!.name))],
  }));
  return (
    <>
      <PageHeader title={t.providers.title} description={t.providers.description(snap.providers.length)} />
      <ProvidersView items={items} categories={snap.categories.map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color }))} />
    </>
  );
}
