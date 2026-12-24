import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/components/account-form";
import { getSnapshot } from "@/lib/baserow/repository";
import { lookupOptions } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.accountForm.editTitle };
}

export default async function EditAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [snap, t] = await Promise.all([getSnapshot(), getT()]);
  const account = snap.accounts.find((a) => a.id === Number(id));
  if (!account) notFound();
  return (
    <div className="mx-auto max-w-4xl">
      <Link href={`/accounts/${account.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{account.name}</Link>
      <PageHeader title={t.accountForm.editTitle} description={account.name} />
      <AccountForm account={account} lookups={lookupOptions(snap)} />
    </div>
  );
}
