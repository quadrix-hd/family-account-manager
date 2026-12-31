import { Link, useSearchParams } from "react-router";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/components/account-form";
import { lookupOptions, useAccountRows } from "@/lib/domain/view-models";
import { useT } from "@/lib/i18n/client";
import { useTitle } from "@/lib/use-title";

export default function NewAccountPage() {
  const t = useT();
  useTitle(t.accountForm.newTitle);
  const { snap, ready } = useAccountRows();
  const [sp] = useSearchParams();
  if (!ready) return null;
  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/accounts" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{t.accountForm.backToAccounts}</Link>
      <PageHeader title={t.accountForm.newTitle} description={t.accountForm.newDescription} />
      <AccountForm lookups={lookupOptions(snap)} defaults={{ person: sp.get("person") ?? undefined }} />
    </div>
  );
}
