import "server-only";
import { baserowEnv } from "@/lib/env";

/**
 * Dünner HTTP-Client für die Baserow REST API.
 * - Authentifizierung ausschließlich serverseitig per Datenbank-Token
 * - Keine Zeileninhalte in Logs (nur Status + Fehlercode)
 */

export class BaserowError extends Error {
  constructor(
    public status: number,
    public code: string,
    public detail: string,
  ) {
    super(`Baserow ${status} ${code}`);
    this.name = "BaserowError";
  }

  /** Für Nutzer verständliche Meldung (ohne interne Details/Token). */
  get userMessage(): string {
    if (this.status === 0) return "Baserow ist nicht erreichbar. Läuft der Container und stimmt BASEROW_URL?";
    if (this.status === 401) return "Baserow lehnt den API-Token ab (ungültig oder fehlende Rechte).";
    if (this.status === 404) return "Datensatz oder Tabelle in Baserow nicht gefunden (Table-IDs prüfen).";
    if (this.code === "ERROR_REQUEST_BODY_VALIDATION") return `Baserow hat die Eingabe abgelehnt: ${this.detail}`;
    return `Baserow-Fehler (${this.status}${this.code ? ", " + this.code : ""}).`;
  }
}

type Query = Record<string, string | number | boolean | undefined>;

export type RowsPage<T> = { count: number; next: string | null; results: T[] };

export type BaserowField = {
  id: number;
  name: string;
  type: string;
  primary: boolean;
  read_only?: boolean;
  select_options?: { id: number; value: string; color: string }[];
  link_row_table_id?: number;
};

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; form?: FormData } = {}): Promise<T> {
  const env = baserowEnv();
  const url = new URL(`${env.BASEROW_URL}/api${path}`);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Token ${env.BASEROW_API_TOKEN}`,
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    console.error(`[baserow] ${method} ${path} → Netzwerkfehler: ${(e as Error).name}`);
    throw new BaserowError(0, "NETWORK_ERROR", "Baserow nicht erreichbar");
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; detail?: unknown };
    const detail = typeof d.detail === "string" ? d.detail : d.detail ? JSON.stringify(d.detail).slice(0, 300) : "";
    // Bewusst nur Methode, Pfad (enthält nur IDs), Status und Fehlercode loggen.
    console.error(`[baserow] ${method} ${path} → ${res.status} ${d.error ?? ""}`);
    throw new BaserowError(res.status, d.error ?? "", detail);
  }
  return data as T;
}

export const baserow = {
  listFields(tableId: number) {
    return request<BaserowField[]>("GET", `/database/fields/table/${tableId}/`);
  },

  async listAllRows<T>(tableId: number): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page < 500; page++) {
      const res = await request<RowsPage<T>>("GET", `/database/rows/table/${tableId}/`, {
        query: { user_field_names: true, size: 200, page },
      });
      out.push(...res.results);
      if (!res.next) break;
    }
    return out;
  },

  getRow<T>(tableId: number, rowId: number) {
    return request<T>("GET", `/database/rows/table/${tableId}/${rowId}/`, { query: { user_field_names: true } });
  },

  createRow<T>(tableId: number, data: Record<string, unknown>) {
    return request<T>("POST", `/database/rows/table/${tableId}/`, { query: { user_field_names: true }, body: data });
  },

  updateRow<T>(tableId: number, rowId: number, data: Record<string, unknown>) {
    return request<T>("PATCH", `/database/rows/table/${tableId}/${rowId}/`, { query: { user_field_names: true }, body: data });
  },

  deleteRow(tableId: number, rowId: number) {
    return request<void>("DELETE", `/database/rows/table/${tableId}/${rowId}/`);
  },

  async batchCreate(tableId: number, items: Record<string, unknown>[]): Promise<number[]> {
    const ids: number[] = [];
    for (let i = 0; i < items.length; i += 200) {
      const res = await request<{ items: { id: number }[] }>("POST", `/database/rows/table/${tableId}/batch/`, {
        query: { user_field_names: true },
        body: { items: items.slice(i, i + 200) },
      });
      ids.push(...res.items.map((r) => r.id));
    }
    return ids;
  },

  async batchUpdate(tableId: number, items: ({ id: number } & Record<string, unknown>)[]) {
    for (let i = 0; i < items.length; i += 200)
      await request("PATCH", `/database/rows/table/${tableId}/batch/`, {
        query: { user_field_names: true },
        body: { items: items.slice(i, i + 200) },
      });
  },

  async batchDelete(tableId: number, ids: number[]) {
    for (let i = 0; i < ids.length; i += 200)
      await request("POST", `/database/rows/table/${tableId}/batch-delete/`, { body: { items: ids.slice(i, i + 200) } });
  },

  uploadFile(file: File) {
    const form = new FormData();
    form.append("file", file, file.name);
    return request<{ name: string; visible_name: string; is_image: boolean }>("POST", `/user-files/upload-file/`, { form });
  },

  /** Lädt eine Mediendatei serverseitig (für den authentifizierten Bild-Proxy). */
  async fetchMedia(fileName: string): Promise<Response> {
    const env = baserowEnv();
    return fetch(`${env.BASEROW_URL}/media/user_files/${encodeURIComponent(fileName)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  },

  /** Verbindungstest inkl. Latenz */
  async ping(tableId: number): Promise<{ ok: boolean; ms: number; error?: string }> {
    const t = Date.now();
    try {
      await request("GET", `/database/rows/table/${tableId}/`, { query: { size: 1 } });
      return { ok: true, ms: Date.now() - t };
    } catch (e) {
      return { ok: false, ms: Date.now() - t, error: e instanceof BaserowError ? e.userMessage : "Unbekannter Fehler" };
    }
  },
};
