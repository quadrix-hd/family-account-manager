import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/components/account-form";
import { getSnapshot } from "@/lib/baserow/repository";
import { lookupOptions } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.accountForm.newTitle };
}

export default async function NewAccountPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  const [snap, sp, t] = await Promise.all([getSnapshot(), searchParams, getT()]);
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/accounts" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{t.accountForm.backToAccounts}</Link>
      <PageHeader title={t.accountForm.newTitle} description={t.accountForm.newDescription} />
      <AccountForm lookups={lookupOptions(snap)} defaults={{ person: sp.person }} />
    </div>
  );
}
