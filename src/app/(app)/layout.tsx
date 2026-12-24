import { AppShell } from "@/components/app-shell";
import { ConfigNotice, ConnectionNotice } from "@/components/system-notice";
import { requireSession } from "@/lib/auth/session";
import { BaserowError } from "@/lib/baserow/client";
import { features, getSnapshot, listShares } from "@/lib/baserow/repository";
import { enrich } from "@/lib/domain/view-models";
import { appConfig, readBaserowEnv } from "@/lib/env";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const cfg = readBaserowEnv();
  let content: React.ReactNode = children;
  let counts = null;

  if (!cfg.ok) content = <ConfigNotice issues={cfg.issues} />;
  else {
    try {
      const snap = await getSnapshot();
      const rows = enrich(snap).filter((r) => !r.archived);
      counts = {
        accounts: rows.length,
        persons: snap.persons.length,
        categories: snap.categories.length,
        providers: snap.providers.length,
        incomplete: rows.filter((r) => r.issues.length).length,
        shares: features().shares ? await listShares().then((l) => l.filter((x) => x.active).length, () => 0) : 0,
      };
    } catch (e) {
      content = <ConnectionNotice message={e instanceof BaserowError ? e.userMessageFor(await getT()) : (await getT()).shell.notice.unexpected} />;
    }
  }

  return (
    <AppShell counts={counts} appName={appConfig.appName} username={session.sub}>
      {content}
    </AppShell>
  );
}
