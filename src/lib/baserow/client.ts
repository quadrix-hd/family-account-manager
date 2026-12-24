import "server-only";
import { baserowEnv } from "@/lib/env";
import { dictionaries, type Messages } from "@/lib/i18n/dictionary";

/**
 * Thin HTTP client for the Baserow REST API.
 * - Authentication only on the server via database token
 * - No row contents in logs (only status + error code)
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

  /** User-friendly message in the given language (no internal details/token). */
  userMessageFor(t: Messages): string {
    const m = t.errors.baserow;
    if (this.status === 0) return m.unreachable;
    if (this.status === 401) return m.unauthorized;
    if (this.status === 404) return m.notFound;
    if (this.code === "ERROR_REQUEST_BODY_VALIDATION") return m.rejected(this.detail);
    return m.other(this.status, this.code);
  }

  /** @deprecated German-only – use `userMessageFor(t)`. Kept for backwards compatibility. */
  get userMessage(): string {
    return this.userMessageFor(dictionaries.de);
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
    console.error(`[baserow] ${method} ${path} → network error: ${(e as Error).name}`);
    throw new BaserowError(0, "NETWORK_ERROR", "Baserow unreachable");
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
    // Deliberately log only method, path (contains only IDs), status and error code.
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

  /** Fetches a media file on the server (for the authenticated image proxy). */
  async fetchMedia(fileName: string): Promise<Response> {
    const env = baserowEnv();
    return fetch(`${env.BASEROW_URL}/media/user_files/${encodeURIComponent(fileName)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  },

  /** Connection test incl. latency. Error text in the language of `t` (German if omitted). */
  async ping(tableId: number, t: Messages = dictionaries.de): Promise<{ ok: boolean; ms: number; error?: string }> {
    const start = Date.now();
    try {
      await request("GET", `/database/rows/table/${tableId}/`, { query: { size: 1 } });
      return { ok: true, ms: Date.now() - start };
    } catch (e) {
      return { ok: false, ms: Date.now() - start, error: e instanceof BaserowError ? e.userMessageFor(t) : t.errors.unknown };
    }
  },
};
