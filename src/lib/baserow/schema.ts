import schemaJson from "../../../schema/baserow-schema.json";

/** Typisierter Zugriff auf schema/baserow-schema.json (gemeinsam mit dem Setup-Skript). */
export type TableKey = "accounts" | "persons" | "categories" | "providers" | "shares" | "system";

type FieldDef = {
  key: string;
  name: string;
  type: string;
  options?: { value: string; color: string }[];
  target?: string;
  related?: { key: string; name: string };
};

type TableDef = { name: string; optionalTable?: boolean; primary: { key: string; name: string }; fields: FieldDef[] };

export const schema = schemaJson as unknown as {
  database: string;
  tables: Record<TableKey, TableDef>;
};

/** Baserow-Feldname für einen App-Feldschlüssel – inkl. Gegenfelder (Reverse-Links). */
export function fieldName(table: TableKey, key: string): string {
  const t = schema.tables[table];
  if (t.primary.key === key) return t.primary.name;
  const f = t.fields.find((x) => x.key === key);
  if (f) return f.name;
  for (const other of Object.values(schema.tables))
    for (const lf of other.fields)
      if (lf.type === "link_row" && lf.related?.key === key && schema.tables[lf.target as TableKey] === t)
        return lf.related.name;
  throw new Error(`Unbekanntes Feld ${table}.${key}`);
}

export function selectOptions(table: TableKey, key: string): string[] {
  return (schema.tables[table].fields.find((f) => f.key === key)?.options ?? []).map((o) => o.value);
}

/** Erwartete Felder einer Tabelle (für die Schema-Prüfung in den Einstellungen). */
export function expectedFields(table: TableKey): { name: string; type: string; optional?: boolean }[] {
  const t = schema.tables[table];
  const list: { name: string; type: string; optional?: boolean }[] = [
    { name: t.primary.name, type: "primary" },
    ...t.fields.map((f) => ({ name: f.name, type: f.type, optional: (f as { optional?: boolean }).optional })),
  ];
  for (const other of Object.values(schema.tables))
    for (const lf of other.fields)
      if (lf.type === "link_row" && lf.related && schema.tables[lf.target as TableKey] === t)
        list.push({ name: lf.related.name, type: "link_row" });
  return list;
}

export const PASSWORD_STATUS = selectOptions("accounts", "passwordStatus");
export const TWO_FACTOR_STATUS = selectOptions("accounts", "twoFactorStatus");
export const ACCOUNT_STATUS = selectOptions("accounts", "accountStatus");
