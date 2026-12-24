# Family Account Manager

Selfhosted Admin-Dashboard zur zentralen Dokumentation aller Accounts, Logins und digitalen Zugänge der Familie.
**Baserow** ist die Datenbank, das Dashboard (Next.js) ist die schnelle, schöne Oberfläche darüber.

- Dashboard mit Kennzahlen, zuletzt bearbeiteten und unvollständigen Accounts
- Account-Verwaltung: Tabelle/Karten, Suche, Filter, Sortierung, Pagination, Bulk-Aktionen, Duplizieren, Archiv
- Familienmitglieder (mit Avatar), Anbieter (mit Logo und Standard-Login-URL), Kategorien (Icon + Farbe)
- Automatische Erkennung fehlender Infos (Login-E-Mail, Benutzername, Passwortstatus, Inhaber, Recovery, Login-URL)
- Globale Suche mit **Ctrl/Cmd + K**
- **Tresor mit Ende-zu-Ende-Verschlüsselung:** Passwort, 2FA (mit Live-Code) und geheime Notizen werden im Browser verschlüsselt, Baserow sieht nur Chiffretext
- **Freigabe-Links:** Zugangsdaten per Link teilen, Ende-zu-Ende-verschlüsselt, mit Ablauf, Einmal-Abruf und optionaler Passphrase
- **Import** aus Chrome, Edge, Firefox, Safari/iPhone und Bitwarden inkl. verschlüsselter Passwörter, dazu ein Katalog mit über 180 Anbietern
- Login mit Rate-Limit, serverseitig widerrufbare Sessions, API-Token nur serverseitig
- Dark Mode (Standard) und Light Mode, responsive mit mobilem Drawer

## Schnellstart

```bash
# 0) Gemeinsames Docker-Netz (einmalig)
docker network create baserow-shared

# 1) Baserow
cd infrastructure/baserow
cp .env.example .env && chmod 600 .env      # Werte eintragen (siehe Kommentare)
docker compose up -d && docker compose logs -f baserow   # warten bis "Baserow is now available"
# → https://<BASEROW_PUBLIC_URL> öffnen, Admin-Account registrieren

# 2) Dashboard
cd ../..
cp .env.example .env && chmod 600 .env
docker compose build
docker compose run --rm -it dashboard node scripts/hash-password.mjs     # → ADMIN_PASSWORD_HASH + SESSION_SECRET in .env
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs     # → Tabellen, Felder, Token, Table-IDs → in .env
# PUBLIC_URL (für Freigabe-Links) und TRUST_PROXY_HOPS in .env setzen
docker compose up -d
docker compose run --rm dashboard node scripts/seed-providers.mjs       # optional: über 180 gängige Anbieter anlegen
# → http://127.0.0.1:3000 (bzw. über den Reverse Proxy)
```

Ausführlich: **[docs/01-installation.md](docs/01-installation.md)**

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [01 – Installation](docs/01-installation.md) | Kompletter Ablauf auf einem frischen Server |
| [02 – Baserow-Einrichtung](docs/02-baserow-einrichtung.md) | Automatisches Setup-Skript, manuelle Einrichtung, Felder/Typen, Token, Table-IDs, Verbindungstest |
| [03 – Backup & Wartung](docs/03-backup-wartung.md) | Backups, Restore, Updates, Serverumzug |
| [04 – Reverse Proxy & Netzwerk](docs/04-reverse-proxy-netzwerk.md) | HTTPS, Pangolin/Caddy/NPM, Baserow auf anderem Host |
| [05 – Architektur & Sicherheit](docs/05-architektur-sicherheit.md) | Aufbau, technische Entscheidungen, Sicherheitskonzept, Krypto-Design |
| [06 – Update](docs/06-update.md) | Update auf neue Versionen (inkl. 1.0 → 1.1) |

## Projektstruktur

```
family-account-manager/
├── src/
│   ├── app/                  Next.js App Router (Seiten, Server Actions, API-Routen)
│   │   ├── (app)/            geschützter Bereich: Dashboard, Accounts, Personen, …
│   │   ├── login/            Login-Seite
│   │   ├── actions/          Server Actions (CRUD, Bulk, Auth)
│   │   └── api/              /api/search, /api/media (Bild-Proxy), /api/health
│   ├── components/           UI (shadcn/ui-Stil auf Radix), Account-Liste, Formulare, Command Palette
│   ├── lib/
│   │   ├── baserow/          API-Client, Schema-Mapping, Repository mit Cache
│   │   ├── auth/             Session, Passwort-Hashing, Rate-Limit
│   │   └── domain/           Vollständigkeit, Suche, Validierung, View-Models
│   └── proxy.ts              Zugriffsschutz vor allen Routen
├── schema/baserow-schema.json  Single Source of Truth für Tabellen & Felder
├── scripts/
│   ├── setup-baserow.mjs     legt Datenbank, Tabellen, Felder, Relationen, Token an
│   ├── hash-password.mjs     erzeugt Login-Hash + Session-Secret
│   └── dev/                  Mock-Baserow + Demo-Daten (nur Entwicklung/Tests)
├── infrastructure/baserow/   Compose, .env.example, backup.sh, restore.sh
├── docs/
├── Dockerfile · docker-compose.yml · .env.example
```

## Entwicklung

```bash
npm install
npm run dev:mock                         # Mock-Baserow auf :8099 (admin@example.com / admin)
BASEROW_URL=http://localhost:8099 BASEROW_ADMIN_EMAIL=admin@example.com BASEROW_ADMIN_PASSWORD=admin \
  node scripts/setup-baserow.mjs --write-env .env.local
echo "BASEROW_URL=http://localhost:8099" >> .env.local
node scripts/hash-password.mjs >> /dev/stdout     # Werte in .env.local eintragen
npm run dev:seed                         # Beispieldaten
npm run dev                              # http://localhost:3000
```

`npm run lint` · `npm run typecheck` · `npm run build`
