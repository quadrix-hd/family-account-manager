# 02 – Baserow setup

## Option A: Automatic (recommended)

```bash
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --lang en
# or without Docker, with Node ≥ 20:
BASEROW_URL=https://baserow.example.com node scripts/setup-baserow.mjs --lang en
```

| Option | Effect |
|---|---|
| `--lang en\|de` | Language of the table and field names (default `de`). Printed as `BASEROW_SCHEMA_LANG` |
| `--workspace "Family"` | Select/create a workspace (default: the first existing one) |
| `--database "…"` | Different database name |
| `--no-seed` | No default categories |
| `--no-token` | Do not create a new token (e.g. when running again) |
| `--write-env .env` | Write table IDs/token directly to a file (only when running with local Node, not in the container) |
| `--dry-run` | Check only, change nothing |

Credentials can also be passed as environment variables: `BASEROW_ADMIN_EMAIL`, `BASEROW_ADMIN_PASSWORD`.

The script is **idempotent**: it detects existing tables and fields and leaves them alone, and adds missing ones. You can therefore run it again after a schema update (`--no-token`). It never changes mismatching field types – it only warns about them.

> Why does the script need your password? In Baserow, tables and fields can only be created with a user login (JWT); database tokens may only edit rows. The password is used for this run only and is not stored anywhere. The dashboard itself only receives the restricted token.

### Schema language

The schema exists with English and German table and field names (`name_en` and `name` in `schema/baserow-schema.json`).
Which variant an installation uses is set by `BASEROW_SCHEMA_LANG` (`en` or `de`, default `de`).
Existing installations keep `de` and need no change. Values of single select fields are recognised in both languages.

## Option B: Manual

1. **Create the database:** in the workspace, click *+ New → Database* and name it "Family Account Manager".
2. **Create the tables:** `Categories`, `People`, `Providers`, `Accounts`. You can delete the default fields "Notes"/"Active", but they do no harm.
3. **Create the fields.** The names must match **exactly**; they are defined in `schema/baserow-schema.json`. The tables below use the English names – set `BASEROW_SCHEMA_LANG=en`. For German names see the [German guide](de/02-baserow-einrichtung.md).

### Categories
| Field | Type |
|---|---|
| Name | Primary field (single line text) |
| Description | Long text |
| Icon | Single line text (e.g. `mail`, `shopping-cart`, `tv`, `shield`, `landmark`, `building-2`, `smartphone`, `wifi`, `house`, `users`, `gamepad-2`, `folder`) |
| Color | Single line text (`blue`, `sky`, `teal`, `emerald`, `lime`, `amber`, `orange`, `rose`, `pink`, `violet`, `indigo`, `slate`, `zinc`) |
| Providers, Accounts | created automatically as the related fields of the links |

### People
| Field | Type |
|---|---|
| Name | Primary field |
| Person ID | Autonumber (optional) |
| Avatar | File |
| Email addresses | Long text (one per line) |
| Phone number | Phone number |
| Relationship | Single line text |
| Notes | Long text |
| Accounts | Related field (automatic) |

### Providers
| Field | Type |
|---|---|
| Name | Primary field |
| Website | URL |
| Login URL | URL |
| Logo | File |
| Description | Long text |
| Notes | Long text |
| Category | Link to table → **Categories** (related field in Categories: "Providers") |
| Accounts | Related field (automatic) |

### Accounts
| Field | Type |
|---|---|
| Account name | Primary field (rename the default primary field "Name") |
| Account ID | Autonumber (optional) |
| Provider | Link → **Providers** (related field: "Accounts") |
| Login URL | URL |
| Username | Single line text |
| Login email | Email |
| Person | Link → **People** (related field: "Accounts") |
| Category | Link → **Categories** (related field: "Accounts") |
| Customer/contract number | Single line text |
| Password status | Single select: `Known`, `Unknown`, `Needs reset`, `Stored in password manager` |
| 2FA status | Single select: `Active`, `Inactive`, `Unknown` |
| Account status | Single select: `Active`, `Inactive`, `Locked`, `Unknown`, `Under review` |
| Recovery method | Long text |
| Password manager reference | Single line text |
| Notes | Long text |
| Archived | Boolean |
| Created on | Created on (with time) |
| Last updated | Last modified (with time) |

### Shares (since 1.1)
| Field | Type |
|---|---|
| Token | Primary field (text) |
| Label | Single line text |
| Account row | Number (0 decimal places) |
| Ciphertext | Long text |
| Passphrase salt | Single line text |
| Expires | Date (with time) |
| Max views | Number |
| Views | Number |
| Revoked | Boolean |
| Last opened | Date (with time) |
| Created on | Created on |

### System (since 1.1)
| Field | Type |
|---|---|
| Key | Primary field (text) |
| Value | Long text |

In addition, **Accounts** gets the field `Vault (encrypted)` (long text), and the password status gets the option `Stored in vault`.

> The fields "Vault (encrypted)", "Ciphertext" and the `vault` row in "System" contain encrypted data only.
> **Do not edit them by hand.** Once the content is altered, it can no longer be decrypted.

**Relations:** for link fields, tick "Create related field in linked table". If your Baserow version offers it, **disable** "Allow multiple relationships" so that, for example, an account has exactly one person. The app only uses the first link anyway.

> Want different field names? Adjust `schema/baserow-schema.json` and rebuild the image. The app and the setup script both read this file.

## Create an API token (manually)

1. Click your name in the top left, then *My settings → Database tokens → Create token*.
2. Enter a name (e.g. `family-account-manager`) and select the workspace.
3. **Permissions:** *Create, Read, Update, Delete* each for the "Family Account Manager" database only, not for all databases.
4. Copy the token and add it to the dashboard's `.env` as `BASEROW_API_TOKEN`.

The token grants row access to exactly this database. It stays on the server; the browser never sees it.

## Find the table IDs

- The ID is part of the table URL: `…/database/<db-id>/table/<TABLE-ID>/<view-id>`
- or open the database menu: *⋮ → View API docs*, which lists all tables with their IDs.

## Configure the application

In `/opt/family-account-manager/.env`:

```env
BASEROW_URL=http://baserow
BASEROW_API_TOKEN=…
BASEROW_ACCOUNTS_TABLE_ID=…
BASEROW_PERSONS_TABLE_ID=…
BASEROW_CATEGORIES_TABLE_ID=…
BASEROW_PROVIDERS_TABLE_ID=…
BASEROW_SHARES_TABLE_ID=…
BASEROW_SYSTEM_TABLE_ID=…
BASEROW_SCHEMA_LANG=en
```

Then run `docker compose up -d`. Environment variables are only read when the container starts.

## Test the connection

1. **In the dashboard:** *Settings* shows "Connected · xx ms", and the schema check reports that everything matches.
2. **On the command line** from the dashboard container (this also checks the Docker network):

```bash
docker compose exec dashboard node -e "fetch(process.env.BASEROW_URL+'/api/database/rows/table/'+process.env.BASEROW_ACCOUNTS_TABLE_ID+'/?size=1',{headers:{Authorization:'Token '+process.env.BASEROW_API_TOKEN}}).then(r=>console.log(r.status))"
```

`200` = all good · `401` = wrong token or missing permissions · `404` = wrong table ID · `fetch failed` error = wrong network/URL (see [04](04-reverse-proxy-network.md)).

## Real data

The app works exclusively with the data in Baserow; no demo data is built in. You can maintain data both in the dashboard and directly in Baserow (e.g. via CSV import). The dashboard picks up changes after `CACHE_TTL_SECONDS` at the latest (default 30 s); changes made through the dashboard itself appear immediately.
