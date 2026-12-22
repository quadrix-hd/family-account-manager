import { PageHeader } from "@/components/page-header";
import { AccountsView } from "@/components/accounts-view";
import { loadAccountRows, lookupOptions } from "@/lib/domain/view-models";

export const metadata = { title: "Alle Accounts" };

export default async function AccountsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ snap, rows }, sp] = await Promise.all([loadAccountRows(), searchParams]);
  const active = rows.filter((r) => !r.archived).length;
  return (
    <>
      <PageHeader title="Alle Accounts" description={`${active} aktive Accounts · ${rows.length - active} archiviert`} />
      <AccountsView rows={rows} lookups={lookupOptions(snap)} initial={sp} />
    </>
  );
}
