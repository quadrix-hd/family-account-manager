import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { BaserowError } from "@/lib/baserow/client";
import { getSnapshot } from "@/lib/baserow/repository";
import { matches, rank } from "@/lib/domain/search";
import { mediaUrl } from "@/lib/domain/view-models";
import { getT } from "@/lib/i18n/server";

/** Global search (command palette). In-memory over the cached snapshot → fast even with many accounts. */
export async function GET(req: Request) {
  if (!(await getSession())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").slice(0, 100).trim();
  if (!q) return NextResponse.json({ accounts: [], persons: [], providers: [], categories: [] });
  const t = await getT();
  try {
    const s = await getSnapshot();
    const sortBy = <T extends { name: string }>(arr: T[]) =>
      arr.sort((a, b) => rank(a.name, q) - rank(b.name, q) || a.name.localeCompare(b.name, "de"));
    const accounts = sortBy(
      s.accounts.filter((a) =>
        matches([a.name, a.provider?.name, a.username, a.loginEmail, a.person?.name, a.category?.name, a.customerNumber], q),
      ),
    )
      .slice(0, 12)
      .map((a) => ({
        id: a.id,
        name: a.name,
        sub: [a.person?.name, a.loginEmail || a.username, a.archived ? t.search.archived : ""].filter(Boolean).join(" · "),
        provider: a.provider?.name ?? "",
      }));
    const persons = sortBy(s.persons.filter((p) => matches([p.name, ...p.emails, p.phone, p.relation], q)))
      .slice(0, 5)
      .map((p) => ({ id: p.id, name: p.name, sub: t.search.accountCount(p.accountIds.length), avatar: mediaUrl(p.avatar?.name) }));
    const providers = sortBy(s.providers.filter((p) => matches([p.name, p.website, p.category?.name], q)))
      .slice(0, 5)
      .map((p) => ({ id: p.id, name: p.name, sub: p.category?.name ?? "" }));
    const categories = sortBy(s.categories.filter((c) => matches([c.name, c.description], q)))
      .slice(0, 5)
      .map((c) => ({ id: c.id, name: c.name, icon: c.icon, color: c.color }));
    return NextResponse.json({ accounts, persons, providers, categories });
  } catch (e) {
    return NextResponse.json({ error: e instanceof BaserowError ? e.userMessageFor(t) : t.search.error }, { status: 502 });
  }
}
