import { PageHeader } from "@/components/page-header";
import { PeopleGrid } from "./people-grid";
import { loadAccountRows, mediaUrl } from "@/lib/domain/view-models";

export const metadata = { title: "Familienmitglieder" };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [{ snap, rows }, sp] = await Promise.all([loadAccountRows(), searchParams]);
  const active = rows.filter((r) => !r.archived);
  const people = snap.persons.map((p) => {
    const mine = active.filter((a) => a.person?.id === p.id);
    return {
      person: p,
      avatar: mediaUrl(p.avatar?.name),
      count: mine.length,
      incomplete: mine.filter((a) => a.issues.length).length,
      score: mine.length ? Math.round(mine.reduce((s, a) => s + a.score, 0) / mine.length) : 100,
      topProviders: [...new Set(mine.map((a) => a.provider?.name).filter(Boolean) as string[])].slice(0, 4),
    };
  });
  const orphan = active.filter((a) => !a.person).length;
  return (
    <>
      <PageHeader title="Familienmitglieder" description={`${snap.persons.length} Personen${orphan ? ` · ${orphan} ${orphan === 1 ? "Account" : "Accounts"} ohne Zuordnung` : ""}`} />
      <PeopleGrid people={people} openNew={sp.new === "1"} orphan={orphan} />
    </>
  );
}
