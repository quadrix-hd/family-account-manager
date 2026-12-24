import { PageHeader } from "@/components/page-header";
import { AccountsView } from "@/components/accounts-view";
import { loadAccountRows, lookupOptions } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.accounts.title };
}

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ snap, rows }, sp, t] = await Promise.all([loadAccountRows(), searchParams, getT()]);
  const active = rows.filter((r) => !r.archived).length;
  return (
    <>
      <PageHeader title={t.accounts.title} description={t.accounts.summary(active, rows.length - active)} />
      <AccountsView rows={rows} lookups={lookupOptions(snap)} initial={sp} />
    </>
  );
}
