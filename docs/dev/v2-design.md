# Family Account Manager v2 – design contract

This document is the binding contract for the v2 rewrite. Backend (Go) and frontend (React SPA) are built
against it in parallel. If something here is ambiguous, choose the more secure and simpler option and
document it in your report.

## Goals

- **One container, one binary, zero third-party Go dependencies** (standard library only, Go ≥ 1.24).
- **No Baserow.** All data lives in one encrypted store file in `/data`.
- **One-command install** (`install.sh`), then a **setup wizard in the browser**.
- **More secure than v1**: encryption at rest for everything, optional TOTP login, audit log,
  setup token, strict CSP, CSRF protection, no secrets in URLs or logs.
- Keep all v1 features and the v1 UI (look & feel, i18n DE/EN, client-side E2E vault, share links, import).

## Repository layout

```
cmd/fam/main.go                 entrypoint: config → store → http server; subcommands (see CLI)
internal/config/                env parsing, paths, defaults
internal/crypt/                 at-rest encryption, key derivation, password hashing, TOTP, random tokens
internal/store/                 data model, encrypted store file, snapshots, CRUD, ID allocation
internal/auth/                  sessions, login flow, rate limiting/lockout
internal/httpapi/               router, middleware (security headers, CSRF, auth, body limits), handlers
internal/setup/                 first-run setup token + wizard logic
internal/migrate/               import from v1 (Baserow REST API)
internal/backup/                passphrase-encrypted backup export/restore
internal/audit/                 audit log helpers (events are stored in the store)
internal/web/                   go:embed of the built SPA (web/dist), SPA fallback handler
web/                            Vite + React 19 + TypeScript SPA (the UI)
install.sh                      one-command installer
Dockerfile, docker-compose.yml  build (node → go → distroless/static), runtime
```

## Configuration (environment)

Only infrastructure settings are env vars. Everything else is configured in the wizard / settings UI and stored in the store.

| Variable | Default | Meaning |
|---|---|---|
| `FAM_SECRET_KEY` | – | 32 random bytes, base64 (std or url). Master key for encryption at rest. **Required in production.** If unset, the server generates one into `/data/secret.key` (0600) and the UI shows a warning that key and data sit together. |
| `FAM_DATA_DIR` | `/data` | Data directory |
| `FAM_LISTEN` | `:3000` | Listen address |
| `FAM_TRUST_PROXY_HOPS` | `1` | Number of reverse proxies in front (client IP from `X-Forwarded-For`, counted from the right). `0` = use the socket address. |
| `FAM_COOKIE_SECURE` | `auto` | `auto` (secure when request is HTTPS or `X-Forwarded-Proto: https` from a trusted hop), `true`, `false` |
| `FAM_SESSION_MAX_AGE` | `168h` | Absolute session lifetime |
| `FAM_SESSION_IDLE` | `24h` | Idle timeout |
| `FAM_LOG_LEVEL` | `info` | `debug`/`info`/`warn`/`error` (structured `log/slog` JSON) |
| `TZ` | `Europe/Berlin` | Time zone |

## Store

- File `/data/store.fam`. Format: `FAMSTORE` (8 bytes magic) + version byte `0x01` + 12-byte nonce + AES-256-GCM ciphertext of the JSON document. AAD = magic+version.
- Key: `HKDF-SHA256(FAM_SECRET_KEY, salt=nil, info="fam/store/v1")`. Media key: info `"fam/media/v1"`. Backup uses a passphrase instead (see Backup).
- Whole document is held in memory behind a `sync.RWMutex`. Every mutation: apply in memory on a copy → serialize → encrypt → write to `store.fam.tmp` → `fsync` → `rename` → `fsync(dir)`. On write failure the in-memory change is rolled back.
- Snapshots: before the first write of each hour, copy the current file to `/data/snapshots/store-YYYYMMDD-HH.fam`; keep the newest 48.
- Document has `"schemaVersion": 1`; migrations are Go functions applied on load.
- IDs: `int64`, per entity type, `next = max(existing)+1`. **Imports from v1 keep the original IDs** (the client-side vault binds ciphertext to `account:<id>` as AAD).
- Media: `/data/media/<id>` (id = 16 random bytes hex), content encrypted with the media key (same envelope as the store with magic `FAMMEDIA`). Store keeps `{id, mime, size, createdAt}`. Only PNG, JPEG, WEBP, GIF (sniffed with `http.DetectContentType`, never trust the client); max 5 MB. Orphaned media are deleted when the referencing entity is deleted/changed.

### Data model (JSON field names = API field names)

```jsonc
{
  "schemaVersion": 1,
  "settings": {
    "appName": "Family Accounts",
    "publicUrl": "",                 // e.g. https://accounts.example.com (share links)
    "defaultLocale": "",             // "", "de", "en" ("" = browser language)
    "completenessIgnore": [],        // subset of login,password,owner,recovery,loginUrl
    "autoLockMinutes": 15            // vault auto-lock in the browser
  },
  "users": [{
    "id": 1, "username": "admin", "displayName": "",
    "passwordHash": "pbkdf2-sha256$600000$<salt b64>$<hash b64>",
    "passwordChangedAt": "RFC3339",
    "totp": { "enabled": false, "secret": "<base32>", "recoveryCodes": ["<sha256 hex>", ...] },
    "createdAt": "RFC3339"
  }],
  "sessions": [{ "id": "<16 bytes hex>", "tokenHash": "<sha256 hex>", "userId": 1, "createdAt": "", "lastSeenAt": "", "expiresAt": "", "ip": "", "userAgent": "" }],
  "categories": [{ "id": 1, "name": "", "description": "", "icon": "", "color": "" }],
  "persons":    [{ "id": 1, "name": "", "avatar": "<mediaId or empty>", "emails": [""], "phone": "", "relation": "", "notes": "" }],
  "providers":  [{ "id": 1, "name": "", "website": "", "loginUrl": "", "logo": "", "description": "", "notes": "", "categoryId": null }],
  "accounts":   [{ "id": 1, "name": "", "providerId": null, "loginUrl": "", "username": "", "loginEmail": "",
                   "personId": null, "categoryId": null, "customerNumber": "",
                   "passwordStatus": null, "twoFactorStatus": null, "accountStatus": "active",
                   "recovery": "", "passwordManagerRef": "", "secret": "", "notes": "", "archived": false,
                   "createdAt": "", "updatedAt": "" }],
  "vault": null,                      // or VaultMeta JSON (opaque to the server except validation, see v1 vault.ts)
  "shares":     [{ "id": 1, "tokenHash": "<sha256 hex>", "label": "", "accountId": null, "ciphertext": "", "passSalt": "",
                   "expiresAt": null, "maxViews": null, "views": 0, "revoked": false, "lastViewedAt": null, "createdAt": "" }],
  "media":      [{ "id": "", "mime": "", "size": 0, "createdAt": "" }],
  "audit":      [{ "at": "", "event": "", "userId": null, "ip": "", "detail": "" }]   // newest last, keep 2000
}
```

Option keys (language-neutral, unchanged from v1): passwordStatus `known|unknown|reset|manager|vault`,
twoFactorStatus `active|inactive|unknown`, accountStatus `active|inactive|locked|unknown|review`.

Share token: the server stores only `sha256(token)`; the token (32 random bytes, base64url) is returned once on creation and is part of the link `/s/<id>-<token>#<key>`. Ciphertext is deleted (set to "") when the last view is used or the share is revoked.

## Authentication & security

- **Passwords:** PBKDF2-HMAC-SHA256 (`crypto/pbkdf2`), 600 000 iterations, 16-byte salt, 32-byte key. Verify in constant time. Hashing concurrency limited to 2 (semaphore). Minimum password length 12.
- **Login flow:** `POST /api/auth/login {username, password}` →
  - success without TOTP: session cookie set, `{ user }`
  - TOTP enabled: `{ totpRequired: true, challenge }` (challenge = random token, valid 5 min, single use, bound to user + IP) → `POST /api/auth/login/totp {challenge, code}` (6-digit TOTP, ±1 step, replay protection: remember last used step; or a recovery code, single use).
- **Rate limiting:** per client IP 5 failed attempts per 15 min, per username 10 failed attempts per 15 min (lockout), plus a global progressive delay when many failures happen (max 5 s). Failed attempts are counted *before* verifying. One in-flight login per IP. Same limits for the TOTP step and setup.
- **Sessions:** 32-byte random token in cookie `fam_session` (`HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` per `FAM_COOKIE_SECURE`). Store only `sha256(token)`. Idle + absolute expiry. Rotate on login; all sessions of a user are revoked on password change except the current one.
- **CSRF:** every non-GET/HEAD request to `/api/*` must carry header `X-FAM-Request: 1` **and**, if an `Origin` header is present, it must match the request host (or `settings.publicUrl`). Otherwise `403 {code:"csrf"}`.
- **Security headers (all responses):**
  `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `X-Robots-Tag: noindex, nofollow`, `Strict-Transport-Security: max-age=31536000` (only when the request is HTTPS). No inline scripts in the SPA (theme bootstrap lives in `/theme-init.js`).
- **Body limits:** JSON 1 MB (import endpoints 8 MB), multipart uploads 6 MB. Reject unknown JSON fields (`DisallowUnknownFields`). Validate every field (lengths, URLs http/https only, emails, enums, IDs exist).
- **No secrets in logs.** Log the request method, path (without query), status, duration, client IP.
- **Timeouts:** `ReadHeaderTimeout 10s`, `ReadTimeout 30s`, `WriteTimeout 60s`, `IdleTimeout 120s`, `MaxHeaderBytes 64KB`. Graceful shutdown on SIGTERM.
- **Setup token:** while no user exists, the server creates a random setup token (stored in memory and written to `/data/setup-token`, 0600), logs it once at `WARN` with the setup URL, and the setup endpoint requires it (constant-time compare, rate-limited). The file is deleted after setup.
- **Audit events:** `login.success`, `login.failed`, `login.locked`, `logout`, `password.changed`, `totp.enabled`, `totp.disabled`, `session.revoked`, `setup.completed`, `vault.initialized`, `vault.changed`, `share.created`, `share.opened`, `share.revoked`, `backup.exported`, `backup.restored`, `import.completed`, `migrate.completed`, `accounts.deleted`, `settings.changed`.

## API

All responses are JSON. Errors: HTTP status + `{ "error": { "code": "<code>", "fields": { "<field>": "<code>" } } }`.
**The server never returns human-readable text – the SPA translates codes** (`web/src/lib/i18n/messages/errors.ts`).
Common codes: `bad_request`, `validation`, `unauthorized`, `forbidden`, `csrf`, `not_found`, `conflict`, `rate_limited` (with `retryAfter` seconds), `too_large`, `setup_required`, `setup_done`, `invalid_setup_token`, `invalid_credentials`, `totp_required`, `invalid_totp`, `locked`, `vault_not_initialized`, `vault_exists`, `share_gone`, `wrong_passphrase` (client-side only), `internal`.
Field validation codes: `required`, `too_long`, `invalid_url`, `invalid_email`, `invalid_enum`, `not_found`, `too_short`, `duplicate`, `invalid`.

Authenticated endpoints require a valid session (else `401 unauthorized`). While setup is not completed, every endpoint except `/api/health`, `/api/config` and `/api/setup` returns `409 setup_required`.

### Public
| Method | Path | Body / Response |
|---|---|---|
| GET | `/api/health` | `{status:"ok"}` (no store details) |
| GET | `/api/config` | `{setupRequired, appName, defaultLocale, version, publicUrl, keyWarning}` (`keyWarning`: true if FAM_SECRET_KEY was not provided; only included for authenticated users) |
| POST | `/api/setup` | `{token, username, password, appName, publicUrl, defaultLocale, seedCategories:bool, locale:"de"/"en"}` → creates admin + settings (+ default categories in the given locale), logs in, returns `{user}` |
| GET | `/api/public/share/{id}` | query `t=<token>` → `{status:"active"|"gone", label, hasPassphrase, expiresAt, remainingViews}`; does not consume a view |
| POST | `/api/public/share/{id}/open` | `{token}` → `{ciphertext, passSalt, remainingViews}`; counts a view; rate limited 30/15 min/IP; `410 share_gone` when expired/revoked/used |

Public endpoints still require the CSRF header for POST.

### Auth & account
| Method | Path | Body / Response |
|---|---|---|
| POST | `/api/auth/login` | `{username,password}` → `{user}` or `{totpRequired:true, challenge}` |
| POST | `/api/auth/login/totp` | `{challenge, code}` → `{user}` |
| POST | `/api/auth/logout` | → `{}` |
| GET | `/api/auth/me` | → `{user:{id,username,displayName,totpEnabled}}` |
| POST | `/api/auth/password` | `{current, new}` → `{}` (revokes other sessions) |
| POST | `/api/auth/totp/setup` | `{password}` → `{secret, otpauthUrl}` (pending until enabled) |
| POST | `/api/auth/totp/enable` | `{code}` → `{recoveryCodes:[10 codes]}` |
| POST | `/api/auth/totp/disable` | `{password, code}` → `{}` |
| GET | `/api/sessions` | → `{sessions:[{id, createdAt, lastSeenAt, ip, userAgent, current}]}` |
| DELETE | `/api/sessions/{id}` | → `{}` |
| POST | `/api/sessions/revoke-others` | → `{revoked:n}` |

### Data
| Method | Path | Body / Response |
|---|---|---|
| GET | `/api/snapshot` | `{accounts, persons, categories, providers, settings}` – accounts **without** `secret`, but with `hasSecret:bool`; persons/providers with `avatarUrl`/`logoUrl` (`/api/media/<id>` or ""). The SPA computes derived data (counts, completeness, search) client-side. |
| GET | `/api/accounts/{id}` | `{account}` including `secret` (envelope) |
| POST | `/api/accounts` | account fields (no id, no secret) → `{account}` |
| PUT | `/api/accounts/{id}` | account fields → `{account}` |
| POST | `/api/accounts/{id}/duplicate` | → `{account}` (name + " (copy)"/" (Kopie)" is sent by the client as `{name}`; secret not copied; passwordStatus `vault` → null) |
| POST | `/api/accounts/delete` | `{ids:[...]}` → `{deleted:n, revokedShares:n}` (active shares of these accounts are revoked) |
| POST | `/api/accounts/bulk` | `{ids, patch:{providerId?, personId?, categoryId?, accountStatus?, passwordStatus?, twoFactorStatus?, archived?}}` (null = clear, absent = keep) → `{updated:n}` |
| PUT | `/api/accounts/{id}/secret` | `{secret:"v1..." or "", passwordStatus?}` → `{}` (passwordStatus absent = keep; allowed `vault`, `unknown`, null) |
| POST/PUT/DELETE | `/api/persons[/{id}]` | person fields; `avatar` = media id or "" |
| POST/PUT/DELETE | `/api/categories[/{id}]` | category fields |
| POST/PUT/DELETE | `/api/providers[/{id}]` | provider fields; `logo` = media id or "" |
| POST | `/api/media` | multipart field `file` → `{id, url}` |
| GET | `/api/media/{id}` | image bytes (auth required), `Cache-Control: private, max-age=3600`, sniffed content type |
| POST | `/api/import` | v1 import payload `{newProviders:[{key,name,website,loginUrl,categoryId}], accounts:[{key,name,providerId,providerKey,personId,categoryId,loginEmail,username,loginUrl}]}` → `{created:[{key,id}], providers:n}` |
| POST | `/api/import/secrets` | `{items:[{id, secret, hasPassword?}]}` (max 2000) → `{saved:n}` (sets passwordStatus `vault` when hasPassword is true or absent, unless it is `reset`) |
| GET | `/api/export/{type}.csv` | `type` ∈ accounts, persons, providers, categories – metadata only, never secrets. CSV-injection safe (prefix `'` for cells starting with `= + - @ \t \r`). |

### Vault (client-side E2E, server stores opaque data)
| Method | Path | Body / Response |
|---|---|---|
| GET | `/api/vault` | `{initialized, meta}` |
| POST | `/api/vault` | `{meta}` → `409 vault_exists` if already set |
| PUT | `/api/vault` | `{meta}` (password change / new recovery key) |

Validate meta like v1 (`src/app/actions/vault.ts`): `v=1`, kdf argon2id with m 19456–262144, t 2–10, p 1–8, salt base64url 16–64, envelopes `^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$` max 40 000 chars.

### Shares
| Method | Path | Body / Response |
|---|---|---|
| GET | `/api/shares` | `{shares:[{id,label,accountId,hasPassphrase,expiresAt,maxViews,views,revoked,lastViewedAt,createdAt,active}]}` |
| POST | `/api/shares` | `{label, accountId, ciphertext, passSalt, expiresAt, maxViews}` → `{id, token}` (expiresAt required, max 30 days; maxViews 1–100 or null) |
| POST | `/api/shares/revoke` | `{ids}` → `{revoked:n}` |
| POST | `/api/shares/purge` | → `{deleted:n}` (removes inactive shares) |

### Settings, audit, backup, migration
| Method | Path | Body / Response |
|---|---|---|
| GET/PUT | `/api/settings` | settings object |
| GET | `/api/audit` | query `limit` (≤500) → `{events:[...]}` newest first |
| POST | `/api/backup/export` | `{passphrase}` (min 12 chars) → file download `fam-backup-YYYYMMDD.fambak`: magic `FAMBACK1` + salt(16) + nonce(12) + AES-256-GCM(ciphertext of the full store JSON + media as base64 map); key = PBKDF2-SHA256(passphrase, salt, 600000). |
| POST | `/api/backup/restore` | multipart `file` + `passphrase` → replaces the store (keeps current users & sessions unless `includeUsers=true`) |
| POST | `/api/migrate/baserow` | `{url, token, tables:{accounts,persons,categories,providers,shares?,system?}, schemaLang:"de"|"en"}` → server reads v1 data from Baserow REST API (`Authorization: Token …`, paging), downloads avatars/logos, **keeps row IDs**, imports vault meta (system table key `vault`) and account secrets; active shares are not migrated. Response `{accounts,persons,categories,providers,media,vault:bool}`. Only allowed while no accounts exist, unless `{replace:true}`. Also usable during setup (wizard step, requires setup token). |

## CLI (`fam` binary)

- `fam` / `fam serve` – run the server
- `fam healthcheck` – used by the Docker HEALTHCHECK (GET `/api/health` on localhost)
- `fam reset-password <username>` – prints a new random password (for lockouts; with the server stopped: `docker compose stop && docker compose run --rm fam reset-password <user>` – the store is locked while the server runs)
- `fam disable-totp <username>`
- `fam gen-key` – prints a new FAM_SECRET_KEY

## Frontend (web/)

- Vite + React 19 + TypeScript + Tailwind 4 + react-router (`createBrowserRouter`), components and styling ported from v1 (`src/components`, shadcn/ui, lucide).
- i18n, client crypto (vault, TOTP, encoding), provider catalog, CSV import parsing/plan, options and completeness logic are reused from v1 `src/lib/*` (moved to `web/src/lib/*`). Server actions become calls to `web/src/lib/api.ts`.
- Data: a `DataProvider` loads `/api/snapshot` and exposes `refresh()`; mutations call the API then refresh.
- Routes: `/setup`, `/login`, `/` (dashboard), `/accounts`, `/accounts/new`, `/accounts/:id`, `/accounts/:id/edit`, `/incomplete`, `/people`, `/people/:id`, `/categories`, `/providers`, `/shares`, `/import`, `/settings` (tabs: general, security [password, TOTP, sessions], vault, language, backup, migration, audit), `/s/:slug` (public share page).
- Locale: localStorage `fam_locale` → `config.defaultLocale` → browser language → `en`.
- The SPA sends `X-FAM-Request: 1` and `credentials: "same-origin"` on every API call; on `401` it redirects to `/login`, on `409 setup_required` to `/setup`.
