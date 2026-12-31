/** RFC 4180 CSV parser (quotes, line breaks in fields, , ; or tab as delimiter) */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== "")) rows.push(row);
  return rows;
}

export type ImportRecord = {
  index: number;
  title: string;
  url: string;
  username: string;
  password: string;
  totp: string;
  note: string;
};

const SYN: Record<keyof Omit<ImportRecord, "index">, string[]> = {
  title: ["name", "title", "titel"],
  url: ["url", "login_uri", "website", "uri", "login url", "web site"],
  username: ["username", "login_username", "user name", "benutzername", "login", "email", "e-mail"],
  password: ["password", "login_password", "passwort", "kennwort"],
  totp: ["login_totp", "otpauth", "totp", "otp"],
  note: ["note", "notes", "notiz", "notizen", "extra", "comments"],
};

/** Detected export format (language-neutral key, label via t.importer.formats) */
export type ImportFormat = "csv" | "bitwarden" | "firefox" | "safari" | "chrome";
/** Reason why a file could not be read (text via t.importer.fileErrors) */
export type CsvError = "empty" | "columns";

export type DetectedFormat = { format: ImportFormat; mapped: Partial<Record<keyof typeof SYN, number>> };

export function detectFormat(header: string[]): DetectedFormat {
  const h = header.map((x) => x.trim().toLowerCase());
  const mapped: DetectedFormat["mapped"] = {};
  for (const [k, names] of Object.entries(SYN) as [keyof typeof SYN, string[]][]) {
    const idx = h.findIndex((x) => names.includes(x));
    if (idx >= 0) mapped[k] = idx;
  }
  let format: ImportFormat = "csv";
  if (h.includes("login_uri")) format = "bitwarden";
  else if (h.includes("httprealm") || h.includes("formactionorigin")) format = "firefox";
  else if (h.includes("otpauth")) format = "safari";
  else if (h.join(",") === "name,url,username,password,note" || h.join(",") === "name,url,username,password") format = "chrome";
  return { format, mapped };
}

export function toRecords(rows: string[][]): { format: ImportFormat; records: ImportRecord[]; error?: CsvError } {
  if (rows.length < 2) return { format: "csv", records: [], error: "empty" };
  const { format, mapped } = detectFormat(rows[0]);
  if (mapped.url === undefined && mapped.title === undefined) return { format, records: [], error: "columns" };
  const get = (r: string[], k: keyof typeof SYN) => (mapped[k] !== undefined ? (r[mapped[k]!] ?? "").trim() : "");
  const records = rows.slice(1).map((r, i) => ({
    index: i,
    title: get(r, "title"),
    url: get(r, "url"),
    username: get(r, "username"),
    password: mapped.password !== undefined ? r[mapped.password] ?? "" : "",
    totp: get(r, "totp"),
    note: get(r, "note"),
  }));
  // Bitwarden exports also contain notes/cards without a login → only entries with URL, login or password
  return { format, records: records.filter((x) => x.url || x.username || x.password) };
}
