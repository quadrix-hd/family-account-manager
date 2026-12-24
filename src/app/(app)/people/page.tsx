import { PageHeader } from "@/components/page-header";
import { PeopleGrid } from "./people-grid";
import { loadAccountRows, mediaUrl } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata() {
  const t = await getT();
  return { title: t.people.title };
}

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const [{ snap, rows }, sp, t] = await Promise.all([loadAccountRows(), searchParams, getT()]);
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
      <PageHeader title={t.people.title} description={t.people.summary(snap.persons.length, orphan)} />
      <PeopleGrid people={people} openNew={sp.new === "1"} orphan={orphan} />
    </>
  );
}
