import { PageHeader } from "@/components/page-header";
import { ImportWizard } from "./import-wizard";
import { features, getSnapshot } from "@/lib/baserow/repository";

export const metadata = { title: "Import" };

export default async function ImportPage() {
  const snap = await getSnapshot();
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Accounts importieren" description="Aus der Passwort-Exportdatei von Chrome, Edge, Firefox, Safari/iPhone oder Bitwarden – inklusive verschlüsselter Passwörter." />
      <ImportWizard
        vaultEnabled={features().vault}
        persons={snap.persons.map((p) => ({ id: p.id, name: p.name }))}
        categories={snap.categories.map((c) => ({ id: c.id, name: c.name }))}
        providers={snap.providers.map((p) => ({ id: p.id, name: p.name, website: p.website, loginUrl: p.loginUrl, categoryId: p.category?.id ?? null }))}
        accounts={snap.accounts.map((a) => ({ id: a.id, name: a.name, providerId: a.provider?.id ?? null, loginEmail: a.loginEmail, username: a.username, hasSecret: a.hasSecret }))}
      />
    </div>
  );
}
