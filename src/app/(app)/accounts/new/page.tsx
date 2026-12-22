import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/components/account-form";
import { getSnapshot } from "@/lib/baserow/repository";
import { lookupOptions } from "@/lib/domain/view-models";

export const metadata = { title: "Neuer Account" };

export default async function NewAccountPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  const [snap, sp] = await Promise.all([getSnapshot(), searchParams]);
  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/accounts" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />Accounts</Link>
      <PageHeader title="Neuer Account" description="Dokumentiere Login-Daten und Zugangsinformationen." />
      <AccountForm lookups={lookupOptions(snap)} defaults={{ person: sp.person }} />
    </div>
  );
}
