import { Link2 } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { SharesTable } from "./shares-table";
import { features, getSnapshot, listShares } from "@/lib/baserow/repository";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.shares.title };
}

export default async function SharesPage() {
  const t = await getT();
  if (!features().shares)
    return (
      <>
        <PageHeader title={t.shares.title} />
        <EmptyState icon={Link2} title={t.shares.notSetUpTitle} description={t.shares.notSetUpDescription} />
      </>
    );
  const [shares, snap] = await Promise.all([listShares(), getSnapshot()]);
  const names = Object.fromEntries(snap.accounts.map((a) => [a.id, a.name]));
  const active = shares.filter((s) => s.active).length;
  return (
    <>
      <PageHeader title={t.shares.title} description={t.shares.summary(active)} />
      <SharesTable shares={shares} accountNames={names} />
    </>
  );
}
