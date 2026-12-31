import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ChevronLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/components/account-form";
import { lookupOptions, useAccountRows } from "@/lib/domain/view-models";
import { api } from "@/lib/api";
import { errorMessage, isApiError } from "@/lib/errors";
import { useT } from "@/lib/i18n/client";
import { useTitle } from "@/lib/use-title";
import NotFound from "./not-found";

export default function EditAccountPage() {
  const t = useT();
  useTitle(t.accountForm.editTitle);
  const id = Number(useParams().id);
  const { snap, ready } = useAccountRows();
  // The encrypted secret is only delivered by GET /api/accounts/{id} (not part of the snapshot)
  const [envelope, setEnvelope] = useState<{ id: number; value: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let alive = true;
    api.account(id).then(
      (r) => alive && setEnvelope({ id, value: r.account.secret ?? "" }),
      (e) => alive && setError(e),
    );
    return () => {
      alive = false;
    };
  }, [id]);

  const account = snap.accounts.find((a) => a.id === id);
  if (!ready) return null;
  if (!account || isApiError(error, "not_found")) return <NotFound />;
  if (error) return <p className="p-8 text-sm text-destructive">{errorMessage(t, error)}</p>;
  if (envelope?.id !== id) return null;
  return (
    <div className="mx-auto max-w-4xl">
      <Link to={`/accounts/${account.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{account.name}</Link>
      <PageHeader title={t.accountForm.editTitle} description={account.name} />
      <AccountForm key={account.id} account={account} envelope={envelope.value || null} lookups={lookupOptions(snap)} />
    </div>
  );
}
