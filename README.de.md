<div align="center">

<img src="src/app/icon.svg" width="72" alt="Logo" />

# Family Account Manager

**Selfhosted Dashboard für alle Accounts, Logins und digitalen Zugänge der Familie –<br/>mit Ende-zu-Ende-verschlüsseltem Tresor und teilbaren Einmal-Links.**

[![CI](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml)
![Version](https://img.shields.io/badge/version-1.3.1-8b5cf6)
![Next.js](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![Baserow](https://img.shields.io/badge/Baserow-3.0-5190ef)
![Docker](https://img.shields.io/badge/Docker-ready-2496ed?logo=docker&logoColor=white)
![Selfhosted](https://img.shields.io/badge/selfhosted-100%25-22c55e)

🇬🇧 [English version](README.md)

<img src="docs/screenshots/dashboard.png" alt="Dashboard" width="900" />

</div>

---

## Warum?

Wer hat welchen Account, mit welcher E-Mail, wo liegt das Passwort, ist 2FA an, wie kommt man im Notfall wieder rein?
Der Family Account Manager beantwortet das an **einer** Stelle. [Baserow](https://baserow.io) ist die Datenbank,
das Dashboard ist die schnelle Oberfläche darüber. Alles läuft auf deinem eigenen Server.

## Features

| | |
|---|---|
| 📊 **Dashboard** | Kennzahlen, zuletzt bearbeitet, unvollständige Accounts, Accounts pro Person |
| 🗂️ **Accounts** | Tabelle oder Karten, Suche, Filter, Sortierung, Bulk-Aktionen, Duplizieren, Archiv |
| 👨‍👩‍👧 **Stammdaten** | Familienmitglieder (Avatar), Anbieter (Logo, Login-URL), Kategorien (Icon + Farbe) |
| 🔐 **Tresor (E2E)** | Passwort, 2FA-Secret mit Live-Code und geheime Notiz – verschlüsselt im Browser (Argon2id + AES-256-GCM). Server und Baserow sehen nur Chiffretext |
| 🔗 **Freigabe-Links** | Zugangsdaten per Link teilen – Ende-zu-Ende-verschlüsselt, mit Ablauf, Einmal-Abruf, optionaler Passphrase und Widerruf |
| 📥 **Import** | Chrome, Edge, Brave, Firefox, Safari/iCloud und Bitwarden (CSV) inkl. verschlüsselter Passwörter, mit Vorschau und Duplikat-Erkennung |
| 🏷️ **Anbieter-Katalog** | Über 180 gängige Dienste (DE/EU) mit Domain-Erkennung, Login-URL und Kategorie |
| 🧩 **Lückenerkennung** | Findet fehlende Infos: Login, Passwort, Inhaber, Recovery, Login-URL |
| ⌨️ **Command Palette** | Globale Suche mit <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> |
| 🌍 **Sprachen** | Oberfläche auf Deutsch und Englisch, pro Benutzer umschaltbar; Baserow-Schema mit deutschen oder englischen Tabellen- und Feldnamen |
| 🌗 **UI** | Dark (Standard) und Light Mode, responsive mit mobilem Drawer |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/accounts.png" alt="Account-Liste" /><p align="center"><sub>Account-Liste mit Filtern</sub></p></td>
    <td width="50%"><img src="docs/screenshots/account-detail.png" alt="Account-Detail" /><p align="center"><sub>Detailseite mit Tresor und Live-2FA-Code</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/share-dialog.png" alt="Freigabe erstellen" /><p align="center"><sub>Freigabe-Link erstellen</sub></p></td>
    <td><img src="docs/screenshots/share-public.png" alt="Öffentliche Freigabe" /><p align="center"><sub>Was der Empfänger sieht</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/search.png" alt="Command Palette" /><p align="center"><sub>Globale Suche (Ctrl + K)</sub></p></td>
    <td><img src="docs/screenshots/dashboard-light.png" alt="Light Mode" /><p align="center"><sub>Light Mode</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/incomplete.png" alt="Unvollständige Accounts" /><p align="center"><sub>Fehlende Infos auf einen Blick</sub></p></td>
    <td><img src="docs/screenshots/people.png" alt="Familienmitglieder" /><p align="center"><sub>Familienmitglieder</sub></p></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/mobile.png" alt="Mobile Ansicht" width="260" /></p>

## Architektur

```
 Browser ──HTTPS──▶ Reverse Proxy (Pangolin / Caddy / NPM / Traefik)
                        │
                        ▼
              ┌───────────────────┐   Docker-Netz    ┌──────────────────────────┐
              │  Dashboard        │  baserow-shared  │  Baserow 3.0             │
              │  Next.js 16       │ ───── REST ────▶ │  + PostgreSQL 16 + Redis │
              │  (Node, non-root) │   DB-Token       │                          │
              └───────────────────┘                  └──────────────────────────┘
       Tresor-Krypto läuft nur im Browser – der Server speichert ausschließlich Chiffretext.
```

- **Baserow** ist die einzige Datenquelle; das Schema ist in [`schema/baserow-schema.json`](schema/baserow-schema.json) definiert und wird per Skript angelegt.
- Der **API-Token** bleibt serverseitig und ist auf diese eine Datenbank beschränkt.
- Details zu Krypto, Sessions, CSP und Bedrohungsmodell: [docs/de/05-architektur-sicherheit.md](docs/de/05-architektur-sicherheit.md)

## Installation

**Voraussetzungen:** Linux-Server mit Docker + Compose-Plugin, eine (Sub-)Domain mit Reverse Proxy für HTTPS.

### 1. Repository holen

```bash
sudo git clone https://github.com/quadrix-hd/family-account-manager.git /opt/family-account-manager
cd /opt/family-account-manager
docker network create baserow-shared        # gemeinsames Netz für Dashboard + Baserow (einmalig)
```

### 2. Baserow starten

Du kannst die mitgelieferte Compose-Datei nutzen oder eine bestehende Baserow-Instanz (≥ 3.0) ins Netz `baserow-shared` hängen.

```bash
cd infrastructure/baserow
cp .env.example .env && chmod 600 .env       # Passwörter, SECRET_KEY und BASEROW_PUBLIC_URL eintragen
docker compose up -d
docker compose logs -f baserow               # warten bis "Baserow is now available"
```

Danach Baserow im Browser öffnen und den Admin-Account registrieren.

### 3. Dashboard konfigurieren

```bash
cd /opt/family-account-manager
cp .env.example .env && chmod 600 .env
docker compose pull                          # fertiges Image von ghcr.io – kein lokaler Build nötig

# Login-Passwort hashen → ADMIN_PASSWORD_HASH und SESSION_SECRET in .env eintragen
docker compose run --rm -it dashboard node scripts/hash-password.mjs

# Datenbank, Tabellen, Felder und einen beschränkten API-Token anlegen
# → ausgegebene BASEROW_*_TABLE_ID, BASEROW_SCHEMA_LANG und BASEROW_API_TOKEN in .env eintragen
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs
```

Tabellen- und Feldnamen sind standardmäßig deutsch. Für englische Namen `--lang en` anhängen.

In der `.env` außerdem setzen:

```env
PUBLIC_URL=https://accounts.example.com   # öffentliche Adresse (für Freigabe-Links)
TRUST_PROXY_HOPS=1                        # Anzahl Reverse Proxys davor
APP_LOCALE=de                             # optional: Standardsprache der Oberfläche (de|en)
```

### 4. Starten

```bash
docker compose up -d
docker compose run --rm dashboard node scripts/seed-providers.mjs   # optional: 180+ Anbieter anlegen
curl -s http://127.0.0.1:3000/api/health                            # {"status":"ok"}
```

### 5. Reverse Proxy

Domain auf `http://<server>:3000` zeigen lassen. Wenn ein SSO/Auth-Layer davor sitzt, müssen
`/s/*`, `/api/share/open` und `/_next/*` **ohne** SSO erreichbar sein, sonst funktionieren Freigabe-Links nicht.
Beispiele für Pangolin, Caddy und Nginx Proxy Manager: [docs/de/04-reverse-proxy-netzwerk.md](docs/de/04-reverse-proxy-netzwerk.md)

> [!IMPORTANT]
> Port 3000 (und 8080 von Baserow) nur für den Reverse Proxy freigeben – per Bindung (`DASHBOARD_BIND`) **und** Firewall.
> Direkt erreichbare Ports umgehen SSO und die IP-basierte Login-Sperre.

Die ausführliche Schritt-für-Schritt-Anleitung steht in **[docs/de/01-installation.md](docs/de/01-installation.md)**.

## Update

```bash
cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh            # Backup vorher
cd /opt/family-account-manager
git pull                                     # nur für Doku-/Compose-Änderungen nötig
docker compose pull
docker compose run --rm dashboard node scripts/setup-baserow.mjs --no-token   # neue Felder/Tabellen ergänzen
docker compose up -d
```

Versionsspezifische Hinweise: [docs/de/06-update.md](docs/de/06-update.md) · Änderungen: [CHANGELOG.md](CHANGELOG.md)

> [!TIP]
> Bei jedem Release werden Images für `linux/amd64` und `linux/arm64` nach `ghcr.io/quadrix-hd/family-account-manager` veröffentlicht.
> Selbst bauen statt herunterladen: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`

## Backup

```bash
cp infrastructure/baserow/{backup,restore}.sh /opt/baserow/     # ins Verzeichnis deiner Baserow-Compose-Datei
cd /opt/baserow
age-keygen -o ~/age-key.txt                                     # einmalig, Schlüssel offline aufbewahren
BACKUP_AGE_RECIPIENT=$(grep -o 'age1[0-9a-z]*' ~/age-key.txt) ./backup.sh
```

Gesichert werden Postgres-Dump, Baserow-Daten, `.env` und Compose-Datei – verschlüsselt mit age oder GPG.
Restore, Cron und Serverumzug: [docs/de/03-backup-wartung.md](docs/de/03-backup-wartung.md)

## Konfiguration

| Variable | Pflicht | Beschreibung |
|---|:-:|---|
| `BASEROW_URL` | ✓ | Interne Baserow-Adresse, Standard `http://baserow` |
| `BASEROW_API_TOKEN` | ✓ | Datenbank-Token (vom Setup-Skript erzeugt) |
| `BASEROW_*_TABLE_ID` | ✓ | IDs von Accounts, Persons, Categories, Providers (+ Shares, System für Tresor/Freigaben) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD_HASH` | ✓ | Login (Hash via `hash-password.mjs`) |
| `SESSION_SECRET` | ✓ | Mind. 32 Zeichen, signiert die Sessions |
| `PUBLIC_URL` | | Öffentliche Adresse für Freigabe-Links |
| `TRUST_PROXY_HOPS` | | Anzahl Reverse Proxys vor dem Dashboard (Standard 1) |
| `COMPLETENESS_IGNORE` | | Lückenprüfungen abschalten, z. B. `recovery,loginUrl` (möglich: `login,password,owner,recovery,loginUrl`) |
| `CACHE_TTL_SECONDS` | | Cache für Baserow-Daten (Standard 30) |
| `APP_LOCALE` | | Standardsprache der Oberfläche (`de`\|`en`). Ohne Angabe: Browsersprache, Fallback Englisch. Benutzer können per Sprachumschalter wechseln |
| `BASEROW_SCHEMA_LANG` | | Sprache der Tabellen-/Feldnamen in Baserow (`de`\|`en`, Standard `de`), gibt das Setup-Skript aus |
| `TZ` | | Zeitzone, Standard `Europe/Berlin` |
| `DASHBOARD_IMAGE` | | Docker-Image, Standard `ghcr.io/quadrix-hd/family-account-manager:latest` – feste Version z. B. `:1.3.1` |

Alle Variablen mit Kommentaren: [`.env.example`](.env.example)

## Sicherheit auf einen Blick

- **Zero-Knowledge-Tresor:** Master-Passwort verlässt nie den Browser; Argon2id → Schlüssel, AES-256-GCM pro Account, Wiederherstellungsschlüssel, Auto-Lock
- **Freigabe-Links:** Schlüssel nur im `#`-Fragment (nie beim Server), optional Passphrase, Chiffretext wird nach letztem Abruf gelöscht
- **Login:** scrypt-Hash, Rate-Limit pro IP gegen parallele Versuche abgesichert, serverseitig widerrufbare Sessions
- **Header:** CSP mit Nonce pro Anfrage, HSTS, `frame-ancestors 'none'`, `no-referrer`, `noindex`
- **Container:** non-root, read-only Dateisystem, `cap_drop: ALL`, kein offener Port nach außen nötig

Sicherheitslücke gefunden? Siehe [SECURITY.md](SECURITY.md).

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [01 – Installation](docs/de/01-installation.md) | Kompletter Ablauf auf einem frischen Server |
| [02 – Baserow-Einrichtung](docs/de/02-baserow-einrichtung.md) | Setup-Skript, manuelle Einrichtung, Felder, Token, Table-IDs |
| [03 – Backup & Wartung](docs/de/03-backup-wartung.md) | Backup, Restore, Cron, Serverumzug |
| [04 – Reverse Proxy & Netzwerk](docs/de/04-reverse-proxy-netzwerk.md) | HTTPS, Pangolin, Caddy, NPM, Firewall |
| [05 – Architektur & Sicherheit](docs/de/05-architektur-sicherheit.md) | Aufbau, Entscheidungen, Krypto-Design, Bedrohungsmodell |
| [06 – Update](docs/de/06-update.md) | Update auf neue Versionen |

## Projektstruktur

```
├── src/
│   ├── app/                    Next.js App Router: Seiten, Server Actions, API-Routen
│   │   ├── (app)/              geschützter Bereich (Dashboard, Accounts, Personen, …)
│   │   ├── s/[slug]/           öffentliche Freigabe-Seite
│   │   └── api/                search, media, share/open, health
│   ├── components/             UI (shadcn/ui auf Radix), Tresor, Formulare, Command Palette
│   ├── lib/
│   │   ├── baserow/            API-Client, Mapping, Repository mit Cache
│   │   ├── auth/               Sessions, Passwort-Hashing, Rate-Limit
│   │   ├── crypto/             Tresor (Argon2id, AES-GCM), TOTP
│   │   ├── i18n/               Übersetzungen (Deutsch/Englisch), Sprachwahl, Formatierung
│   │   ├── import/             CSV-Parser und Import-Planung
│   │   └── domain/             Vollständigkeit, Suche, Validierung
│   └── proxy.ts                Zugriffsschutz + CSP vor allen Routen
├── schema/baserow-schema.json  Single Source of Truth für Tabellen & Felder
├── scripts/                    setup-baserow, hash-password, seed-providers, dev/ (Mock + Demo-Daten)
├── infrastructure/baserow/     Compose, .env.example, backup.sh, restore.sh
└── docs/                       Anleitungen (Englisch, Deutsch unter docs/de/) + Screenshots
```

## Entwicklung

Ohne echte Baserow-Instanz – mit dem mitgelieferten Mock:

```bash
npm install
npm run dev:mock                                   # Mock-Baserow auf :8099 (admin@example.com / admin)
BASEROW_URL=http://localhost:8099 BASEROW_ADMIN_EMAIL=admin@example.com BASEROW_ADMIN_PASSWORD=admin \
  node scripts/setup-baserow.mjs --write-env .env.local
node scripts/hash-password.mjs                     # Werte in .env.local eintragen
npm run dev:seed                                   # Beispieldaten
npm run dev                                        # http://localhost:3000
```

`npm run lint` · `npm run typecheck` · `npm run build` · Mitmachen: [CONTRIBUTING.md](CONTRIBUTING.md) (Englisch)

## Tech-Stack

[Next.js 16](https://nextjs.org) (App Router) · TypeScript · Tailwind CSS · [shadcn/ui](https://ui.shadcn.com) / Radix · Lucide ·
[jose](https://github.com/panva/jose) · [hash-wasm](https://github.com/Daninet/hash-wasm) (Argon2id) · Web Crypto API · zod · [Baserow](https://baserow.io) · Docker
