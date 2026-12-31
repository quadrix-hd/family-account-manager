import { useSearchParams } from "react-router";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AccountsView } from "@/components/accounts-view";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { lookupOptions, useAccountRows } from "@/lib/domain/view-models";
import { useT } from "@/lib/i18n/client";
import { useTitle } from "@/lib/use-title";

export default function AccountsPage() {
  const t = useT();
  useTitle(t.accounts.title);
  const { snap, rows, ready } = useAccountRows();
  const [sp] = useSearchParams();
  if (!ready) return null;
  const active = rows.filter((r) => !r.archived).length;
  return (
    <>
      <PageHeader
        title={t.accounts.title}
        description={t.accounts.summary(active, rows.length - active)}
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={api.exportUrl("accounts")} download="accounts.csv"><Download />{t.accounts.exportCsv}</a>
          </Button>
        }
      />
      <AccountsView rows={rows} lookups={lookupOptions(snap)} initial={Object.fromEntries(sp)} />
    </>
  );
}
