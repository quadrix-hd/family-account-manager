import { Link2 } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { SharesTable } from "./shares-table";
import { features, getSnapshot, listShares } from "@/lib/baserow/repository";

export const metadata = { title: "Freigaben" };

export default async function SharesPage() {
  if (!features().shares)
    return (
      <>
        <PageHeader title="Freigaben" />
        <EmptyState icon={Link2} title="Noch nicht eingerichtet" description="Setup-Skript mit --no-token erneut ausführen und BASEROW_SHARES_TABLE_ID sowie BASEROW_SYSTEM_TABLE_ID in die .env eintragen." />
      </>
    );
  const [shares, snap] = await Promise.all([listShares(), getSnapshot()]);
  const names = Object.fromEntries(snap.accounts.map((a) => [a.id, a.name]));
  const active = shares.filter((s) => s.active).length;
  return (
    <>
      <PageHeader title="Freigaben" description={`${active} aktive Links · Inhalte sind Ende-zu-Ende-verschlüsselt, hier siehst du nur Metadaten.`} />
      <SharesTable shares={shares} accountNames={names} />
    </>
  );
}
