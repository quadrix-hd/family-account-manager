import schemaJson from "../../../schema/baserow-schema.json";

/** Typed access to schema/baserow-schema.json (shared with the setup script). */
export type TableKey = "accounts" | "persons" | "categories" | "providers" | "shares" | "system";
export type SchemaLang = "de" | "en";

type Named = { key: string; name: string; name_en: string };
type OptionDef = { key: string; value: string; value_en: string; color: string };
type FieldDef = Named & {
  type: string;
  optional?: boolean;
  options?: OptionDef[];
  target?: string;
  related?: Named;
};
type TableDef = { name: string; name_en: string; optionalTable?: boolean; primary: Named; fields: FieldDef[] };
type SeedCategory = { key: string; name: string; name_en: string; icon: string; color: string; description: string; description_en: string };

export const schema = schemaJson as unknown as {
  database: string;
  database_en: string;
  tables: Record<TableKey, TableDef>;
  seed: { categories: SeedCategory[] };
};

/**
 * Language of the table/field names in Baserow. Existing installations were created in German,
 * so "de" stays the default; new installations can use `setup-baserow.mjs --lang en`.
 */
export function schemaLang(): SchemaLang {
  return process.env.BASEROW_SCHEMA_LANG?.trim().toLowerCase() === "en" ? "en" : "de";
}

const nameOf = (x: { name: string; name_en: string }) => (schemaLang() === "en" ? x.name_en : x.name);

export function tableName(table: TableKey): string {
  return nameOf(schema.tables[table]);
}

/** Baserow field name for an app field key – including reverse link fields. */
export function fieldName(table: TableKey, key: string): string {
  const t = schema.tables[table];
  if (t.primary.key === key) return nameOf(t.primary);
  const f = t.fields.find((x) => x.key === key);
  if (f) return nameOf(f);
  for (const other of Object.values(schema.tables))
    for (const lf of other.fields)
      if (lf.type === "link_row" && lf.related?.key === key && schema.tables[lf.target as TableKey] === t)
        return nameOf(lf.related);
  throw new Error(`Unknown field ${table}.${key}`);
}

function optionDefs(table: TableKey, key: string): OptionDef[] {
  return schema.tables[table].fields.find((f) => f.key === key)?.options ?? [];
}

/** Baserow option value (German or English) → language-neutral key. Unknown custom options are passed through. */
export function optionKey(table: TableKey, key: string, value: string | null): string | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  const hit = optionDefs(table, key).find((o) => o.value.toLowerCase() === v || o.value_en.toLowerCase() === v);
  return hit ? hit.key : value;
}

/** Candidate Baserow values for an option key – the configured language first, then the other one. */
export function optionValues(table: TableKey, key: string, optKey: string): string[] {
  const o = optionDefs(table, key).find((x) => x.key === optKey);
  if (!o) return [optKey];
  return schemaLang() === "en" ? [o.value_en, o.value] : [o.value, o.value_en];
}

/** Expected fields of a table (for the schema check in the settings). */
export function expectedFields(table: TableKey): { name: string; type: string; optional?: boolean }[] {
  const t = schema.tables[table];
  const list: { name: string; type: string; optional?: boolean }[] = [
    { name: nameOf(t.primary), type: "primary" },
    ...t.fields.map((f) => ({ name: nameOf(f), type: f.type, optional: f.optional })),
  ];
  for (const other of Object.values(schema.tables))
    for (const lf of other.fields)
      if (lf.type === "link_row" && lf.related && schema.tables[lf.target as TableKey] === t)
        list.push({ name: nameOf(lf.related), type: "link_row" });
  return list;
}

/** All spellings of a default category (German + English), e.g. for matching the provider catalog. */
export function categoryAliases(germanName: string): string[] {
  const c = schema.seed.categories.find((x) => x.name.toLowerCase() === germanName.toLowerCase());
  return c ? [c.name, c.name_en] : [germanName];
}
