#!/usr/bin/env node
/**
 * DEVELOPMENT/TESTING ONLY: minimal Baserow API emulation (in-memory, optional JSON persistence).
 * Implements exactly the endpoints used by setup-baserow.mjs and the dashboard.
 * Schema-language agnostic: works with German and English table/field names alike.
 *
 *   node scripts/dev/mock-baserow.mjs            # Port 8099, User admin@example.com / admin
 *   MOCK_PORT=8099 MOCK_DB=/tmp/mock.json node scripts/dev/mock-baserow.mjs
 */
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const PORT = Number(process.env.MOCK_PORT || 8099);
const DBFILE = process.env.MOCK_DB;
const USER = { email: "admin@example.com", password: "admin", first_name: "Admin" };

let S = {
  seq: 1, workspaces: [], apps: [], tables: [], fields: [], rows: {}, tokens: [], files: {}, autonum: {},
};
if (DBFILE && existsSync(DBFILE)) S = JSON.parse(readFileSync(DBFILE, "utf8"));
const save = () => DBFILE && writeFileSync(DBFILE, JSON.stringify(S));
const id = () => S.seq++;
const now = () => new Date().toISOString();

const send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const err = (res, status, error, detail) => send(res, status, { error, detail });

async function readBody(req) {
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  return Buffer.concat(chunks);
}

function auth(req) {
  const h = req.headers.authorization || "";
  if (h.startsWith("JWT ")) return { kind: "jwt" };
  if (h.startsWith("Token ")) {
    const t = S.tokens.find((t) => t.key === h.slice(6));
    if (t) return { kind: "token", token: t };
  }
  return null;
}

const tableFields = (tid) => S.fields.filter((f) => f.table_id === tid).sort((a, b) => a.order - b.order);
const primaryOf = (tid) => tableFields(tid).find((f) => f.primary);
const fieldJson = (f) => {
  const { reverse_of: _r, ...rest } = f; void _r;
  return rest;
};

function cellOut(f, row) {
  const v = row["f" + f.id];
  switch (f.type) {
    case "link_row": {
      let ids;
      if (f.reverse_of) {
        const owner = S.fields.find((x) => x.id === f.reverse_of);
        ids = (S.rows[owner.table_id] || []).filter((r) => (r["f" + owner.id] || []).includes(row.id)).map((r) => r.id);
      } else ids = v || [];
      const prim = primaryOf(f.link_row_table_id);
      return ids
        .map((i) => (S.rows[f.link_row_table_id] || []).find((r) => r.id === i))
        .filter(Boolean)
        .map((r) => ({ id: r.id, value: r["f" + prim.id] ?? "" }));
    }
    case "single_select": {
      const o = (f.select_options || []).find((o) => o.id === v);
      return o ? { id: o.id, value: o.value, color: o.color } : null;
    }
    case "file":
      return (v || []).map((x) => S.files[x.name]).filter(Boolean);
    case "boolean":
      return !!v;
    case "created_on":
      return row.__created;
    case "last_modified":
      return row.__updated;
    case "autonumber":
      return row["f" + f.id] ?? null;
    default:
      return v ?? (["text", "long_text", "url", "email", "phone_number"].includes(f.type) ? "" : null);
  }
}

function rowOut(tid, row, userNames) {
  const out = { id: row.id, order: String(row.id) + ".00000000000000000000" };
  for (const f of tableFields(tid)) out[userNames ? f.name : "field_" + f.id] = cellOut(f, row);
  return out;
}

function cellIn(f, value) {
  switch (f.type) {
    case "link_row":
      if (f.reverse_of) throw new Error("Mock: writing to reverse link fields is not supported");
      if (!Array.isArray(value)) throw new Error(`${f.name}: array expected`);
      if (f.link_row_multiple_relationships === false && value.length > 1) throw new Error(`${f.name}: only one link allowed`);
      return value.map((x) => (typeof x === "object" ? x.id : Number(x)));
    case "single_select": {
      if (value === null || value === undefined) return null;
      const o = (f.select_options || []).find((o) => o.id === value || o.value === value);
      if (!o) throw new Error(`The provided select option value '${value}' is not a valid select option.`);
      return o.id;
    }
    case "file":
      return (value || []).map((x) => ({ name: x.name }));
    case "boolean":
      return !!value;
    case "email":
      if (value && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) throw new Error(`${f.name}: invalid email`);
      return value ?? "";
    case "url":
      if (value && !/^https?:\/\//.test(value) && !/^[\w-]+\.[\w.-]+/.test(value)) throw new Error(`${f.name}: invalid URL`);
      return value ?? "";
    case "number":
      if (value === null || value === "" || value === undefined) return null;
      if (Number.isNaN(Number(value))) throw new Error(`${f.name}: not a number`);
      return String(Math.trunc(Number(value)));
    case "date":
      if (!value) return null;
      if (Number.isNaN(Date.parse(value))) throw new Error(`${f.name}: not a date`);
      return new Date(value).toISOString();
    case "created_on":
    case "last_modified":
    case "autonumber":
      throw new Error(`${f.name}: read-only`);
    default:
      return value;
  }
}

function applyRow(tid, row, body, userNames) {
  const fields = tableFields(tid);
  for (const [k, v] of Object.entries(body)) {
    if (k === "id") continue;
    const f = userNames ? fields.find((x) => x.name === k) : fields.find((x) => "field_" + x.id === k);
    if (!f) throw new Error(`Field ${k} does not exist`);
    row["f" + f.id] = cellIn(f, v);
  }
  row.__updated = now();
}

function newRow(tid) {
  const row = { id: id(), __created: now(), __updated: now() };
  for (const f of tableFields(tid))
    if (f.type === "autonumber") {
      S.autonum[f.id] = (S.autonum[f.id] || 0) + 1;
      row["f" + f.id] = S.autonum[f.id];
    }
  return row;
}

function createField(tid, body) {
  if (tableFields(tid).some((f) => f.name === body.name)) throw Object.assign(new Error("ERROR_FIELD_WITH_SAME_NAME_ALREADY_EXISTS"), { code: 400 });
  const known = ["text", "long_text", "url", "email", "phone_number", "boolean", "file", "single_select", "created_on", "last_modified", "autonumber", "link_row", "number", "date"];
  if (!known.includes(body.type)) throw Object.assign(new Error("ERROR_FIELD_TYPE_DOES_NOT_EXIST"), { code: 400 });
  const f = {
    id: id(), table_id: tid, name: body.name, type: body.type, primary: !!body.primary,
    order: tableFields(tid).length, read_only: ["created_on", "last_modified", "autonumber"].includes(body.type),
  };
  if (body.type === "single_select") f.select_options = (body.select_options || []).map((o) => ({ id: id(), value: o.value, color: o.color }));
  if (body.type === "link_row") {
    f.link_row_table_id = body.link_row_table_id;
    f.link_row_multiple_relationships = body.link_row_multiple_relationships ?? true;
    if (body.has_related_field !== false) {
      const t = S.tables.find((t) => t.id === tid);
      let name = t.name;
      let i = 2;
      while (tableFields(body.link_row_table_id).some((x) => x.name === name)) name = `${t.name} - ${i++}`;
      const rel = {
        id: id(), table_id: body.link_row_table_id, name, type: "link_row", primary: false,
        order: tableFields(body.link_row_table_id).length, link_row_table_id: tid, link_row_related_field_id: f.id,
        link_row_multiple_relationships: true, reverse_of: f.id,
      };
      S.fields.push(rel);
      f.link_row_related_field_id = rel.id;
    }
  }
  if (body.type === "autonumber") {
    let n = 0;
    for (const r of S.rows[tid] || []) r["f" + f.id] = ++n;
    S.autonum[f.id] = n;
  }
  S.fields.push(f);
  return f;
}

function matchesSearch(tid, row, q) {
  q = q.toLowerCase();
  return tableFields(tid).some((f) => {
    const v = cellOut(f, row);
    const s = Array.isArray(v) ? v.map((x) => x.value ?? x.visible_name).join(" ") : v && typeof v === "object" ? v.value : String(v ?? "");
    return String(s).toLowerCase().includes(q);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  const m = (re) => p.match(re);
  const userNames = url.searchParams.get("user_field_names") === "true";
  let mt;
  try {
    // ---- Media (public, like real Baserow)
    if ((mt = m(/^\/media\/user_files\/([\w.-]+)$/)) && req.method === "GET") {
      const f = S.files[mt[1]];
      if (!f) return err(res, 404, "NOT_FOUND");
      res.writeHead(200, { "Content-Type": f.mime_type });
      return res.end(Buffer.from(f.__data, "base64"));
    }
    if (p === "/api/_health/") return send(res, 200, { ok: true });
    if (p === "/api/settings/") return send(res, 200, { instance_id: "mock" });

    if (p === "/api/user/token-auth/" && req.method === "POST") {
      const b = JSON.parse((await readBody(req)).toString() || "{}");
      if ((b.email || b.username) !== USER.email || b.password !== USER.password)
        return err(res, 401, "ERROR_INVALID_CREDENTIALS", "Invalid credentials");
      const t = randomBytes(16).toString("hex");
      return send(res, 200, { user: { first_name: USER.first_name, username: USER.email }, access_token: t, refresh_token: t, token: t });
    }

    const a = auth(req);
    if (!a) return err(res, 401, "ERROR_INVALID_ACCESS_TOKEN", "Missing or invalid auth");
    const body = ["POST", "PATCH"].includes(req.method) && !p.includes("upload-file") ? JSON.parse((await readBody(req)).toString() || "{}") : null;
    const jwtOnly = () => {
      if (a.kind !== "jwt") throw Object.assign(new Error("ERROR_NO_PERMISSION_TO_TABLE"), { code: 401 });
    };
    const tokenAllowsTable = (tid, perm) => {
      if (a.kind === "jwt") return;
      const t = S.tables.find((t) => t.id === tid);
      const scope = a.token.permissions[perm];
      const ok = scope === true || (Array.isArray(scope) && scope.some(([k, v]) => (k === "database" && v === t.database_id) || (k === "table" && v === tid)));
      if (!ok) throw Object.assign(new Error("ERROR_NO_PERMISSION_TO_TABLE"), { code: 401 });
    };

    if (p === "/api/workspaces/") {
      jwtOnly();
      if (req.method === "GET") return send(res, 200, S.workspaces);
      const w = { id: id(), name: body.name };
      S.workspaces.push(w); save();
      return send(res, 200, w);
    }
    if ((mt = m(/^\/api\/applications\/workspace\/(\d+)\/$/))) {
      jwtOnly();
      const wid = Number(mt[1]);
      if (req.method === "GET")
        return send(res, 200, S.apps.filter((x) => x.workspace_id === wid).map((x) => ({ ...x, tables: S.tables.filter((t) => t.database_id === x.id) })));
      const app = { id: id(), name: body.name, type: body.type, workspace_id: wid };
      S.apps.push(app); save();
      return send(res, 200, { ...app, tables: [] });
    }
    if ((mt = m(/^\/api\/database\/tables\/database\/(\d+)\/$/)) && req.method === "POST") {
      jwtOnly();
      const t = { id: id(), name: body.name, database_id: Number(mt[1]), order: S.tables.length };
      S.tables.push(t);
      S.rows[t.id] = [];
      const head = body.data && body.first_row_header ? body.data[0] : ["Name", "Notes", "Active"];
      head.forEach((h, i) => createField(t.id, { name: h, type: i === 0 ? "text" : "text", primary: i === 0 }));
      save();
      return send(res, 200, t);
    }
    if ((mt = m(/^\/api\/database\/fields\/table\/(\d+)\/$/))) {
      const tid = Number(mt[1]);
      if (req.method === "GET") {
        tokenAllowsTable(tid, "read");
        return send(res, 200, tableFields(tid).map(fieldJson));
      }
      jwtOnly();
      const f = createField(tid, body); save();
      return send(res, 200, fieldJson(f));
    }
    if ((mt = m(/^\/api\/database\/fields\/(\d+)\/$/)) && req.method === "PATCH") {
      jwtOnly();
      const f = S.fields.find((x) => x.id === Number(mt[1]));
      if (!f) return err(res, 404, "ERROR_FIELD_DOES_NOT_EXIST");
      if (body.name) f.name = body.name;
      if (body.select_options) f.select_options = body.select_options.map((o) => ({ id: o.id || id(), value: o.value, color: o.color }));
      save();
      return send(res, 200, fieldJson(f));
    }
    if (p === "/api/database/tokens/" && req.method === "POST") {
      jwtOnly();
      const t = { id: id(), name: body.name, workspace: body.workspace, key: randomBytes(16).toString("hex"), permissions: { create: true, read: true, update: true, delete: true } };
      S.tokens.push(t); save();
      return send(res, 200, t);
    }
    if ((mt = m(/^\/api\/database\/tokens\/(\d+)\/$/)) && req.method === "PATCH") {
      jwtOnly();
      const t = S.tokens.find((x) => x.id === Number(mt[1]));
      Object.assign(t.permissions, body.permissions || {}); save();
      return send(res, 200, t);
    }
    if (p === "/api/user-files/upload-file/" && req.method === "POST") {
      const raw = await readBody(req);
      const ct = req.headers["content-type"] || "";
      const boundary = ct.split("boundary=")[1];
      const part = raw.toString("latin1").split("--" + boundary).find((s) => s.includes('name="file"'));
      if (!part) return err(res, 400, "ERROR_INVALID_FILE");
      const [head, ...rest] = part.split("\r\n\r\n");
      const data = Buffer.from(rest.join("\r\n\r\n").replace(/\r\n$/, ""), "latin1");
      const orig = (head.match(/filename="([^"]+)"/) || [])[1] || "file";
      const mime = (head.match(/Content-Type: ([^\r\n]+)/i) || [])[1] || "application/octet-stream";
      const name = randomBytes(12).toString("hex") + "_" + orig.replace(/[^\w.-]/g, "_");
      const base = `http://localhost:${PORT}/media/user_files/${name}`;
      S.files[name] = {
        url: base, thumbnails: { tiny: { url: base }, small: { url: base } }, visible_name: orig, name, size: data.length,
        mime_type: mime, is_image: mime.startsWith("image/"), uploaded_at: now(), __data: data.toString("base64"),
      };
      save();
      const { __data: _d, ...pub } = S.files[name]; void _d;
      return send(res, 200, pub);
    }

    // ---- Rows
    if ((mt = m(/^\/api\/database\/rows\/table\/(\d+)\/batch\/$/))) {
      const tid = Number(mt[1]);
      const rows = S.rows[tid];
      if (req.method === "POST") {
        tokenAllowsTable(tid, "create");
        const created = body.items.map((it) => { const r = newRow(tid); applyRow(tid, r, it, userNames); return r; });
        rows.push(...created); save();
        return send(res, 200, { items: created.map((r) => rowOut(tid, r, userNames)) });
      }
      if (req.method === "PATCH") {
        tokenAllowsTable(tid, "update");
        const out = body.items.map((it) => { const r = rows.find((x) => x.id === it.id); if (!r) throw Object.assign(new Error("ERROR_ROW_DOES_NOT_EXIST"), { code: 404 }); applyRow(tid, r, it, userNames); return r; });
        save();
        return send(res, 200, { items: out.map((r) => rowOut(tid, r, userNames)) });
      }
    }
    if ((mt = m(/^\/api\/database\/rows\/table\/(\d+)\/batch-delete\/$/)) && req.method === "POST") {
      const tid = Number(mt[1]);
      tokenAllowsTable(tid, "delete");
      S.rows[tid] = S.rows[tid].filter((r) => !body.items.includes(r.id)); save();
      return send(res, 204);
    }
    if ((mt = m(/^\/api\/database\/rows\/table\/(\d+)\/$/))) {
      const tid = Number(mt[1]);
      if (!S.rows[tid]) return err(res, 404, "ERROR_TABLE_DOES_NOT_EXIST");
      if (req.method === "GET") {
        tokenAllowsTable(tid, "read");
        const size = Math.min(Number(url.searchParams.get("size") || 100), 200);
        const page = Number(url.searchParams.get("page") || 1);
        const q = url.searchParams.get("search");
        let all = S.rows[tid];
        if (q) all = all.filter((r) => matchesSearch(tid, r, q));
        const slice = all.slice((page - 1) * size, page * size);
        const next = page * size < all.length ? `http://localhost:${PORT}${p}?page=${page + 1}&size=${size}` : null;
        return send(res, 200, { count: all.length, next, previous: null, results: slice.map((r) => rowOut(tid, r, userNames)) });
      }
      if (req.method === "POST") {
        tokenAllowsTable(tid, "create");
        const r = newRow(tid);
        applyRow(tid, r, body, userNames);
        S.rows[tid].push(r); save();
        return send(res, 200, rowOut(tid, r, userNames));
      }
    }
    if ((mt = m(/^\/api\/database\/rows\/table\/(\d+)\/(\d+)\/$/))) {
      const tid = Number(mt[1]);
      const r = (S.rows[tid] || []).find((x) => x.id === Number(mt[2]));
      if (!r) return err(res, 404, "ERROR_ROW_DOES_NOT_EXIST", "The row does not exist.");
      if (req.method === "GET") { tokenAllowsTable(tid, "read"); return send(res, 200, rowOut(tid, r, userNames)); }
      if (req.method === "PATCH") { tokenAllowsTable(tid, "update"); applyRow(tid, r, body, userNames); save(); return send(res, 200, rowOut(tid, r, userNames)); }
      if (req.method === "DELETE") { tokenAllowsTable(tid, "delete"); S.rows[tid] = S.rows[tid].filter((x) => x !== r); save(); return send(res, 204); }
    }
    return err(res, 404, "URL_NOT_FOUND", `${req.method} ${p}`);
  } catch (e) {
    return err(res, e.code || 400, "ERROR_REQUEST_BODY_VALIDATION", e.message);
  }
});
server.listen(PORT, () => console.log(`[mock-baserow] http://localhost:${PORT}  (Login: ${USER.email} / ${USER.password})`));
