import { Link } from "react-router";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CircleCheck, FileUp, Info, KeyRound, Loader2, LockKeyhole, ShieldCheck, Sparkles, TriangleAlert, Upload } from "lucide-react";
import { parseCsv, toRecords } from "@/lib/import/csv";
import { matchCategory } from "@/lib/catalog/providers";
import { buildPlan, type CategoryOpt, type ExistingAccount, type ExistingProvider, type PlanRow } from "@/lib/import/plan";
import { api } from "@/lib/api";
import { useData } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { useAccountRows } from "@/lib/domain/view-models";
import { PageHeader } from "@/components/page-header";
import { useTitle } from "@/lib/use-title";
import { useVault } from "@/components/vault/vault-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/dictionary";

type Props = {
  persons: { id: number; name: string }[];
  categories: CategoryOpt[];
  providers: ExistingProvider[];
  accounts: ExistingAccount[];
};

const howto = (t: Messages) => [
  { app: "Chrome / Edge / Brave", steps: t.importer.howto.chrome },
  { app: "Firefox", steps: t.importer.howto.firefox },
  { app: t.importer.howto.safariApp, steps: t.importer.howto.safari },
  { app: "Bitwarden / Vaultwarden", steps: t.importer.howto.bitwarden },
];

/** Lenient URL like v1's import action: "amazon.de" → "https://amazon.de/"; anything that is not http(s) is dropped. */
function normalizeUrl(v: string): string {
  const s = v.trim();
  if (!s) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

export default function ImportPage() {
  const t = useT();
  useTitle(t.importer.metaTitle);
  const { snap, ready } = useAccountRows();
  if (!ready) return null;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t.importer.title} description={t.importer.description} />
      <ImportWizard
        persons={snap.persons.map((p) => ({ id: p.id, name: p.name }))}
        categories={snap.categories.map((c) => ({ id: c.id, name: c.name }))}
        providers={snap.providers.map((p) => ({ id: p.id, name: p.name, website: p.website, loginUrl: p.loginUrl, categoryId: p.category?.id ?? null }))}
        accounts={snap.accounts.map((a) => ({ id: a.id, name: a.name, providerId: a.provider?.id ?? null, loginEmail: a.loginEmail, username: a.username, hasSecret: a.hasSecret }))}
      />
    </div>
  );
}

function ImportWizard({ persons, categories, providers, accounts }: Props) {
  const t = useT();
  const ti = t.importer;
  const { refresh } = useData();
  const vault = useVault();
  const [personId, setPersonId] = useState("");
  const [fileName, setFileName] = useState("");
  const [format, setFormat] = useState("");
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [filter, setFilter] = useState<"all" | "create" | "addSecret" | "skip">("all");
  const [withPasswords, setWithPasswords] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [done, setDone] = useState<{ created: number; secrets: number; providers: number } | null>(null);
  const [limit, setLimit] = useState(200);
  const running = useRef(false);

  const onFile = async (f: File) => {
    if (f.size > 10 * 1024 * 1024) return toast.error(ti.fileErrors.tooLarge);
    const text = await f.text();
    const parsed = toRecords(parseCsv(text));
    if (parsed.error) return toast.error(ti.fileErrors[parsed.error]);
    const person = persons.find((p) => String(p.id) === personId);
    setFileName(f.name);
    setFormat(ti.formats[parsed.format]);
    setRows(buildPlan(parsed.records, { providers, accounts, categories, personId: person?.id ?? null, personName: person?.name ?? "", unknownName: t.common.unknown }));
    setDone(null);
  };

  const update = (key: string, patch: Partial<PlanRow>) => setRows((rs) => rs!.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.action === filter), [rows, filter]);
  const selected = (rows ?? []).filter((r) => r.include && r.action !== "skip");
  const selectedWithPw = selected.filter((r) => r.password || r.totp || r.note);
  const counts = useMemo(() => {
    const c = { create: 0, addSecret: 0, skip: 0 };
    for (const r of rows ?? []) c[r.action]++;
    return c;
  }, [rows]);
  const newProvidersCount = new Set(selected.filter((r) => r.action === "create" && r.provider.kind === "new").map((r) => (r.provider as { key: string }).key)).size;

  const run = async () => {
    if (running.current) return;
    running.current = true;
    try {
      await runImport();
    } finally {
      running.current = false;
    }
  };

  const runImport = async () => {
    const needsVault = withPasswords && selectedWithPw.length > 0;
    if (needsVault) {
      if (!(await vault.ensureUnlocked())) return;
    }
    setBusy(true);
    try {
      // 1) Create accounts + new providers (without secrets)
      const toCreate = selected.filter((r) => r.action === "create");
      const provMap = new Map<string, Extract<PlanRow["provider"], { kind: "new" }>>();
      for (const r of toCreate) if (r.provider.kind === "new") provMap.set(r.provider.key, r.provider);
      const catId = (name: string) => matchCategory(categories, name)?.id ?? null;
      let created: { key: string; id: number }[] = [];
      let providersCreated = 0;
      if (toCreate.length) {
        setProgress(ti.creating(toCreate.length));
        const r = await api.importAccounts({
          newProviders: [...provMap.values()].map((p) => ({ key: p.key, name: p.name, website: normalizeUrl(p.website), loginUrl: normalizeUrl(p.loginUrl), categoryId: catId(p.categoryName) })),
          accounts: toCreate.map((x) => ({
            key: x.key,
            name: x.name,
            providerId: x.provider.kind === "existing" ? x.provider.id : null,
            providerKey: x.provider.kind === "new" ? x.provider.key : null,
            personId: x.personId,
            categoryId: x.categoryId,
            loginEmail: x.loginEmail,
            username: x.username,
            loginUrl: normalizeUrl(x.loginUrl),
          })),
        });
        created = r.created;
        providersCreated = r.providers;
        // Switch created rows immediately: a retry (e.g. after an encryption error) then only
        // adds the credentials instead of creating the accounts twice.
        const idByKey = new Map(created.map((c) => [c.key, c.id]));
        setRows((rs) => rs!.map((x) => (idByKey.has(x.key) ? { ...x, action: "addSecret", duplicateOf: idByKey.get(x.key)!, reason: "createdPending", include: !!(x.password || x.totp || x.note) } : x)));
      }

      // 2) Encrypt secrets in the browser and save them
      let secrets = 0;
      if (needsVault) {
        const idByKey = new Map(created.map((c) => [c.key, c.id]));
        const items: { id: number; secret: string; hasPassword: boolean }[] = [];
        for (const r of selectedWithPw) {
          const id = r.action === "addSecret" ? r.duplicateOf : idByKey.get(r.key);
          if (!id) continue;
          items.push({
            id,
            secret: await vault.encrypt(id, { password: r.password || undefined, totp: r.totp || undefined, note: r.note || undefined }),
            hasPassword: !!r.password,
          });
          if (items.length % 25 === 0) setProgress(ti.encrypting(items.length, selectedWithPw.length));
        }
        for (let i = 0; i < items.length; i += 200) {
          setProgress(ti.saving(Math.min(i + 200, items.length), items.length));
          const r = await api.importSecrets(items.slice(i, i + 200));
          secrets += r.saved;
        }
      }
      setDone({ created: created.length, secrets, providers: providersCreated });
      setRows(null);
      await refresh();
      toast.success(ti.finished);
    } catch (e) {
      toast.error(ti.incomplete(errorMessage(t, e)));
      void refresh();
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  if (done)
    return (
      <Card className="mx-auto max-w-xl p-8 text-center">
        <CircleCheck className="mx-auto size-10 text-success" />
        <h2 className="mt-4 text-lg font-semibold">{ti.finished}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {ti.doneSummary(done.created, done.providers, done.secrets)}
        </p>
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-left text-[13px]">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>{ti.deleteCsv}</span>
        </div>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild><Link to="/accounts?sort=updated">{ti.toAccounts}</Link></Button>
          <Button variant="outline" onClick={() => setDone(null)}>{ti.anotherFile}</Button>
        </div>
      </Card>
    );

  if (!rows)
    return (
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card className="p-6">
          <div className="grid gap-4">
            <div className="grid gap-1.5">
              <span className="text-[13px] font-medium">{ti.owner}</span>
              <NativeSelect value={personId} onChange={(e) => setPersonId(e.target.value)} aria-label={ti.person}>
                <option value="">{ti.assignLater}</option>
                {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </NativeSelect>
              <span className="text-xs text-muted-foreground">{ti.ownerHint}</span>
            </div>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files[0];
                if (f) void onFile(f);
              }}
              className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition hover:border-primary/50 hover:bg-primary/5"
            >
              <span className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary"><FileUp className="size-6" /></span>
              <span className="font-medium">{ti.dropTitle}</span>
              <span className="text-xs text-muted-foreground">{ti.dropHint}</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} aria-label={ti.fileInput} />
            </label>
            <div className="flex items-start gap-2 rounded-lg border border-success/25 bg-success/5 p-3 text-[13px]">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
              <span className="text-muted-foreground">
                {ti.privacyBefore}<b className="text-foreground">{ti.privacyStrong}</b>{ti.privacyAfter}
              </span>
            </div>
          </div>
        </Card>
        <Card className="p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Info className="size-4 text-primary" />{ti.howto.title}</h3>
          <div className="mt-4 grid gap-3">
            {howto(t).map((h) => (
              <div key={h.app}>
                <div className="text-[13px] font-medium">{h.app}</div>
                <div className="text-xs text-muted-foreground">{h.steps}</div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{ti.howto.tip}</p>
        </Card>
      </div>
    );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
        <Sparkles className="size-5 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{fileName}</div>
          <div className="text-xs text-muted-foreground">{ti.detected(format, rows.length)}</div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[13px]">
          {([
            ["all", ti.filterAll(rows.length)],
            ["create", ti.filterCreate(counts.create)],
            ["addSecret", ti.filterAddSecret(counts.addSecret)],
            ["skip", ti.filterSkip(counts.skip)],
          ] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={cn("rounded-md border px-2.5 py-1", filter === k ? "border-primary/50 bg-primary/10" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="max-h-[60vh] overflow-auto scrollbar-thin">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="sticky top-0 z-10 border-b bg-card text-left text-[12px] text-muted-foreground">
              <tr>
                <th className="w-10 py-2.5 pl-4">
                  <Checkbox
                    checked={shown.length > 0 && shown.filter((r) => r.action !== "skip").every((r) => r.include)}
                    onCheckedChange={(c) => setRows((rs) => rs!.map((r) => (shown.includes(r) && r.action !== "skip" ? { ...r, include: !!c } : r)))}
                    aria-label={ti.selectAll}
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">{ti.colName}</th>
                <th className="px-3 py-2.5 font-medium">{ti.colProvider}</th>
                <th className="px-3 py-2.5 font-medium">{ti.colLogin}</th>
                <th className="px-3 py-2.5 font-medium">{ti.colSecret}</th>
                <th className="px-3 py-2.5 font-medium">{ti.colPerson}</th>
                <th className="px-3 py-2.5 font-medium">{ti.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shown.slice(0, limit).map((r) => (
                <tr key={r.key} className={cn(!r.include && "opacity-50")}>
                  <td className="py-2 pl-4">
                    <Checkbox
                      checked={r.include}
                      disabled={r.reason === "app"}
                      onCheckedChange={(c) =>
                        // Skipped rows can deliberately be created anyway
                        update(r.key, r.action === "skip" ? { include: !!c, action: c ? "create" : "skip" } : { include: !!c })
                      }
                      aria-label={ti.importRow(r.name)}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <Input value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} className="h-8 min-w-44 text-[13px]" disabled={r.action !== "create"} />
                  </td>
                  <td className="px-3 py-2">
                    {r.provider.kind === "none" ? <span className="text-muted-foreground">–</span> : (
                      <span className="flex items-center gap-1.5">
                        <span className="truncate">{r.provider.name}</span>
                        {r.provider.kind === "new" ? <Badge tone="info">{ti.newBadge}</Badge> : null}
                      </span>
                    )}
                  </td>
                  <td className="max-w-56 truncate px-3 py-2">{r.loginEmail || r.username || <span className="text-muted-foreground">–</span>}</td>
                  <td className="px-3 py-2">
                    <span className="flex gap-1">
                      {r.password ? <Badge tone="success"><KeyRound />{ti.pwBadge}</Badge> : null}
                      {r.totp ? <Badge tone="success">2FA</Badge> : null}
                      {r.note ? <Badge tone="neutral">{ti.noteBadge}</Badge> : null}
                      {!r.password && !r.totp && !r.note ? <span className="text-muted-foreground">–</span> : null}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <NativeSelect value={r.personId ?? ""} onChange={(e) => update(r.key, { personId: e.target.value ? Number(e.target.value) : null })} className="h-8 w-auto min-w-32 text-[13px]" disabled={r.action !== "create"} aria-label={ti.person}>
                      <option value="">–</option>
                      {persons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </NativeSelect>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {r.action === "create" ? (
                      <Badge tone="success">{ti.statusNew}</Badge>
                    ) : r.action === "addSecret" ? (
                      <Badge tone="info">{r.reason ? ti.reasons[r.reason] : null}</Badge>
                    ) : (
                      <Badge tone="muted">{r.reason ? ti.reasons[r.reason] : null}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > limit ? (
            <div className="border-t p-3 text-center">
              <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + 200)}>{ti.showMore(Math.min(200, shown.length - limit), shown.length - limit)}</Button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border bg-popover/95 p-4 shadow-lg backdrop-blur">
        <div className="text-sm">
          <b>{selected.filter((r) => r.action === "create").length}</b> {ti.summaryNewAccounts} · <b>{newProvidersCount}</b> {ti.summaryNewProviders} ·{" "}
          <b>{selected.filter((r) => r.action === "addSecret").length}</b> {ti.summaryAddSecrets}
        </div>
        {selectedWithPw.length ? (
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Checkbox checked={withPasswords} onCheckedChange={(c) => setWithPasswords(!!c)} />
            <LockKeyhole className="size-3.5" />{ti.withPasswords(selectedWithPw.length)}
          </label>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {progress ? <span className="text-xs text-muted-foreground">{progress}</span> : null}
          <Button variant="ghost" onClick={() => setRows(null)} disabled={busy}>{t.common.cancel}</Button>
          <Button onClick={run} disabled={busy || selected.length === 0}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}{ti.importButton}</Button>
        </div>
      </div>
    </div>
  );
}
