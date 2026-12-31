/**
 * Form fields for the v1 → v2 migration (Baserow REST API), shared by the setup wizard and settings.
 * The caller owns the state and decides when to submit (`migrationRequest(value)` → api.migrateBaserow).
 */
import { DatabaseZap } from "lucide-react";
import { Field, Input, NativeSelect } from "./ui/input";
import { Checkbox } from "./ui/misc";
import { useT } from "@/lib/i18n/client";
import type { api } from "@/lib/api";

export const MIGRATION_TABLES = ["accounts", "persons", "categories", "providers", "system", "shares"] as const;
const REQUIRED_TABLES = ["accounts", "persons", "categories", "providers"] as const;
type TableKey = (typeof MIGRATION_TABLES)[number];

export type MigrationValue = {
  url: string;
  token: string;
  tables: Record<TableKey, string>;
  schemaLang: "de" | "en";
  replace: boolean;
};

export type MigrationResult = Awaited<ReturnType<typeof api.migrateBaserow>>;

export function emptyMigration(locale: "de" | "en"): MigrationValue {
  return { url: "", token: "", tables: { accounts: "", persons: "", categories: "", providers: "", system: "", shares: "" }, schemaLang: locale, replace: false };
}

/** Client-side check; returns field → message key ("required" | "invalid_url" | "invalid"). */
export function validateMigration(v: MigrationValue): Record<string, "required" | "invalid_url" | "invalid"> {
  const e: Record<string, "required" | "invalid_url" | "invalid"> = {};
  if (!v.url.trim()) e.url = "required";
  else if (!/^https?:\/\/[^\s/]+/i.test(v.url.trim())) e.url = "invalid_url";
  if (!v.token.trim()) e.token = "required";
  for (const k of MIGRATION_TABLES) {
    const raw = v.tables[k].trim();
    if (!raw) {
      if ((REQUIRED_TABLES as readonly string[]).includes(k)) e[`tables.${k}`] = "required";
    } else if (!/^\d{1,12}$/.test(raw)) e[`tables.${k}`] = "invalid";
  }
  return e;
}

export function migrationRequest(v: MigrationValue): Parameters<typeof api.migrateBaserow>[0] {
  const tables: Record<string, number | null> = {};
  for (const k of MIGRATION_TABLES) tables[k] = v.tables[k].trim() ? Number(v.tables[k]) : null;
  return { url: v.url.trim().replace(/\/+$/, ""), token: v.token.trim(), tables, schemaLang: v.schemaLang, ...(v.replace ? { replace: true } : {}) };
}

export function MigrationFields({
  value, onChange, errors, showReplace, disabled,
}: {
  value: MigrationValue;
  onChange: (v: MigrationValue) => void;
  /** field → translated message (keys: url, token, tables.<name>, schemaLang) */
  errors?: Record<string, string[] | undefined>;
  showReplace?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const m = t.settings.migration;
  const set = (patch: Partial<MigrationValue>) => onChange({ ...value, ...patch });
  return (
    <fieldset disabled={disabled} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={m.url} htmlFor="mig-url" hint={m.urlHint} error={errors?.url}>
          <Input id="mig-url" value={value.url} onChange={(e) => set({ url: e.target.value })} placeholder="http://baserow" inputMode="url" autoComplete="off" spellCheck={false} />
        </Field>
        <Field label={m.token} htmlFor="mig-token" hint={m.tokenHint} error={errors?.token}>
          <Input id="mig-token" type="password" value={value.token} onChange={(e) => set({ token: e.target.value })} autoComplete="off" spellCheck={false} />
        </Field>
      </div>
      <div className="grid gap-2">
        <div>
          <span className="flex items-center gap-2 text-[13px] font-medium"><DatabaseZap className="size-3.5 text-muted-foreground" />{m.tables}</span>
          <p className="text-xs text-muted-foreground">{m.tablesHint}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {MIGRATION_TABLES.map((k) => {
            const optional = !(REQUIRED_TABLES as readonly string[]).includes(k);
            return (
              <Field key={k} label={optional ? `${m.tableNames[k]} (${m.optional})` : m.tableNames[k]} htmlFor={`mig-t-${k}`} error={errors?.[`tables.${k}`]}>
                <Input
                  id={`mig-t-${k}`}
                  value={value.tables[k]}
                  onChange={(e) => set({ tables: { ...value.tables, [k]: e.target.value.replace(/\D/g, "") } })}
                  inputMode="numeric"
                  className="font-mono"
                  autoComplete="off"
                />
              </Field>
            );
          })}
        </div>
      </div>
      <Field label={m.schemaLang} htmlFor="mig-lang" hint={m.schemaLangHint} error={errors?.schemaLang}>
        <NativeSelect id="mig-lang" value={value.schemaLang} onChange={(e) => set({ schemaLang: e.target.value === "en" ? "en" : "de" })} className="sm:w-60">
          <option value="de">{m.schemaDe}</option>
          <option value="en">{m.schemaEn}</option>
        </NativeSelect>
      </Field>
      {showReplace ? (
        <label className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
          <Checkbox checked={value.replace} onCheckedChange={(c) => set({ replace: c === true })} className="mt-0.5" />
          <span>
            <span className="font-medium">{m.replace}</span>
            <span className="block text-xs text-muted-foreground">{m.replaceHint}</span>
          </span>
        </label>
      ) : null}
    </fieldset>
  );
}

export function MigrationResultView({ r }: { r: MigrationResult }) {
  const m = useT().settings.migration;
  return (
    <div className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm">
      <p className="font-medium text-success">{m.done}</p>
      <p className="mt-1 text-muted-foreground">{m.result(r.accounts, r.persons, r.providers, r.categories, r.media)}</p>
      <p className="mt-1 text-muted-foreground">{r.vault ? m.resultVault : m.resultNoVault}</p>
    </div>
  );
}
