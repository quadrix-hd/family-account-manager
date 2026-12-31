<div align="center">

<img src="web/public/favicon.svg" width="72" alt="Logo" />

# Family Account Manager

**Selfhosted Dashboard für alle Accounts, Logins und digitalen Zugänge der Familie –<br/>mit Ende-zu-Ende-verschlüsseltem Tresor und teilbaren Einmal-Links.**

[![CI](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml/badge.svg)](https://github.com/quadrix-hd/family-account-manager/actions/workflows/ci.yml)
[![Release image](https://github.com/quadrix-hd/family-account-manager/actions/workflows/release.yml/badge.svg)](https://github.com/quadrix-hd/family-account-manager/pkgs/container/family-account-manager)
![Version](https://img.shields.io/badge/version-2.0.0-8b5cf6)
![Go](https://img.shields.io/badge/Go-1.24-00add8?logo=go&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ed?logo=docker&logoColor=white)
![Selfhosted](https://img.shields.io/badge/selfhosted-100%25-22c55e)

🇬🇧 [English version](README.md)

<img src="docs/screenshots/dashboard.png" alt="Dashboard" width="900" />

</div>

---

## Warum?

Wer hat welchen Account, mit welcher E-Mail, wo liegt das Passwort, ist 2FA an, wie kommt man im Notfall wieder rein?
Der Family Account Manager beantwortet das an **einer** Stelle – auf deinem eigenen Server.

**Version 2** ist eine komplette Neuentwicklung: ein einzelnes Go-Binary mit eingebauter Oberfläche, alle Daten verschlüsselt gespeichert,
mit einem Befehl installiert und im Browser eingerichtet. Keine externe Datenbank, ca. 20 MB Image, wenige Dutzend MB RAM.

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

## Features

| | |
|---|---|
| 📊 **Dashboard** | Kennzahlen, zuletzt bearbeitet, unvollständige Accounts, Accounts pro Person |
| 🗂️ **Accounts** | Tabellen- oder Kartenansicht, Suche, Filter, Sortierung, Massenaktionen, Duplizieren, Archivieren |
| 👨‍👩‍👧 **Stammdaten** | Familienmitglieder (Avatar), Anbieter (Logo, Login-URL), Kategorien (Icon + Farbe) |
| 🔐 **Tresor (E2E)** | Passwort, 2FA-Secret mit Live-Code und geheime Notiz – im Browser verschlüsselt (Argon2id + AES-256-GCM). Der Server sieht nur Geheimtext |
| 🔗 **Freigabe-Links** | Zugangsdaten per Link teilen – Ende-zu-Ende-verschlüsselt, mit Ablauf, Einmal-Abruf, optionaler Passphrase und Widerruf |
| 📥 **Import** | Chrome, Edge, Brave, Firefox, Safari/iCloud und Bitwarden (CSV) inkl. verschlüsselter Passwörter, mit Vorschau und Duplikaterkennung |
| 🏷️ **Anbieterkatalog** | 180+ gängige Dienste (Fokus DE/EU) mit Domain-Erkennung, Login-URL und Kategorie |
| 🧩 **Lückenerkennung** | Findet fehlende Angaben: Login, Passwort, Besitzer, Wiederherstellung, Login-URL |
| ⌨️ **Befehlspalette** | Globale Suche mit <kbd>Strg</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> |
| 🌍 **Sprachen** | Oberfläche auf Deutsch und Englisch, pro Nutzer umschaltbar |
| 🌗 **UI** | Dark (Standard) und Light Mode, responsiv mit mobilem Menü |

**Neu in v2**

| | |
|---|---|
| 📦 **Ein Container** | Ein statisches Go-Binary (nur Standardbibliothek) mit eingebetteter Oberfläche. Kein Baserow, kein PostgreSQL, kein Redis |
| 🔒 **Verschlüsselt gespeichert** | Alle Daten – Metadaten, Bilder, Sessions, Audit-Log – in einer AES-256-GCM-verschlüsselten Datei |
| 🧙 **Setup-Assistent** | Installation mit einem Befehl, dann Admin-Konto, App-Name, öffentliche URL und Sprache im Browser |
| 📱 **TOTP-Login** | Optionaler Zwei-Faktor-Login per Authenticator-App mit Wiederherstellungscodes |
| 🧾 **Audit-Log** | Logins, Fehlversuche, Abrufe von Freigabe-Links, Backups, Einstellungsänderungen |
| 🖥️ **Session-Verwaltung** | Aktive Sessions sehen und widerrufen, überall sonst abmelden |
| 💾 **Backups** | Mit Passphrase verschlüsseltes Backup zum Herunterladen und Wiederherstellen in der Oberfläche, dazu stündliche Snapshots |
| 🔁 **v1-Migration** | Übernimmt im Setup-Assistenten alles aus einer v1-Installation (Baserow) – der Tresor öffnet sich mit demselben Master-Passwort |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/accounts.png" alt="Account-Liste" /><p align="center"><sub>Account-Liste mit Filtern</sub></p></td>
    <td width="50%"><img src="docs/screenshots/account-detail.png" alt="Account-Detail" /><p align="center"><sub>Detailseite mit Tresor und Live-2FA-Code</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/share-dialog.png" alt="Freigabe-Link erstellen" /><p align="center"><sub>Freigabe-Link erstellen</sub></p></td>
    <td><img src="docs/screenshots/share-public.png" alt="Öffentliche Freigabeseite" /><p align="center"><sub>Was der Empfänger sieht</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/search.png" alt="Befehlspalette" /><p align="center"><sub>Globale Suche (Strg + K)</sub></p></td>
    <td><img src="docs/screenshots/dashboard-light.png" alt="Light Mode" /><p align="center"><sub>Light Mode</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/incomplete.png" alt="Unvollständige Accounts" /><p align="center"><sub>Fehlende Angaben auf einen Blick</sub></p></td>
    <td><img src="docs/screenshots/people.png" alt="Familienmitglieder" /><p align="center"><sub>Familienmitglieder</sub></p></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/setup.png" alt="Einrichtungs-Assistent" /><p align="center"><sub>Einrichtungs-Assistent nach der Ein-Befehl-Installation</sub></p></td>
    <td><img src="docs/screenshots/settings-security.png" alt="Sicherheitseinstellungen" /><p align="center"><sub>Zwei-Faktor-Anmeldung und aktive Sitzungen</sub></p></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/mobile.png" alt="Mobile Ansicht" width="260" /></p>

## Architektur

```
 Browser ──HTTPS──▶ Reverse Proxy (Caddy / NPM / Traefik / Pangolin)
   │                     │
   │                     ▼  127.0.0.1:3000
   │        ┌──────────────────────────────────────────────┐
   │        │  fam – ein Go-Binary (distroless, uid 65532) │
   │        │  ├─ eingebettete React-SPA                   │
   │        │  ├─ JSON-API (Sessions, CSRF, Rate-Limits)   │
   │        │  └─ verschl. Speicher ── AES-256-GCM ──┐     │
   │        └────────────────────────────────────────│─────┘
   │                                                 ▼
   │                         ./data/store.fam · media/ · snapshots/
   │                         (Schlüssel: FAM_SECRET_KEY in .env – getrennt sichern)
   │
   └─ Tresor: Argon2id + AES-256-GCM im Browser – der Server speichert nur Geheimtext.
```

- **Ein Prozess, eine Datei:** Der gesamte Datenbestand liegt im Speicher und wird atomar (schreiben → fsync → umbenennen) nach `store.fam` geschrieben.
- **Zwei Verschlüsselungsebenen:** Der Speicher ist mit einem aus `FAM_SECRET_KEY` abgeleiteten Schlüssel verschlüsselt; Passwörter, 2FA-Secrets und geheime Notizen sind zusätzlich im Browser mit deinem Master-Passwort Ende-zu-Ende-verschlüsselt.
- Details, Bedrohungsmodell und Krypto-Design: [docs/de/05-architektur-sicherheit.md](docs/de/05-architektur-sicherheit.md)

## Schnellstart

**Voraussetzungen:** ein Linux-Server (amd64 oder arm64). Docker installiert das Skript auf Wunsch mit.

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

Der Installer

1. prüft Docker und das Compose-Plugin (und bietet an, Docker zu installieren),
2. fragt nach Installationsverzeichnis (Standard `/opt/family-account-manager`), Bind-Adresse, Port, Reverse Proxy und Zeitzone,
3. schreibt `docker-compose.yml` und eine `.env` mit frisch erzeugtem Schlüssel (`chmod 600`),
4. legt `data/` für den Container-Benutzer (uid 65532) an, lädt das Image und startet es,
5. gibt einen Einmal-Link wie `http://<server>:3000/setup#token=…` aus – öffnen und den **Setup-Assistenten** im Browser abschließen.

> [!IMPORTANT]
> Den `FAM_SECRET_KEY` aus der `.env` **getrennt** von den Daten sichern (z. B. im Passwortmanager). Ohne ihn lässt sich `./data` nicht entschlüsseln.

Skript erst lesen? `curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh && less install.sh && sh install.sh`.
Unbeaufsichtigt: `FAM_NONINTERACTIVE=1 FAM_DIR=/opt/fam FAM_PORT=3000 FAM_BIND=127.0.0.1 sh install.sh` – siehe [docs/de/01-installation.md](docs/de/01-installation.md).

### Manuelle Installation (Docker Compose)

```bash
sudo mkdir -p /opt/family-account-manager && cd /opt/family-account-manager
sudo curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/docker-compose.yml
sudo curl -fsSL -o .env https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/.env.example
sudo sed -i "s|^FAM_SECRET_KEY=.*|FAM_SECRET_KEY=$(openssl rand -base64 32)|" .env && sudo chmod 600 .env
sudo mkdir -p data && sudo chown 65532:65532 data && sudo chmod 700 data
sudo docker compose up -d
sudo cat data/setup-token        # → http://127.0.0.1:3000/setup#token=<token> öffnen
```

### Reverse Proxy

Die App hinter einen Reverse Proxy mit HTTPS stellen und Port 3000 an `127.0.0.1` gebunden lassen (oder per Firewall abschotten).
Sitzt ein SSO davor, müssen diese Pfade **ohne** SSO erreichbar sein, damit Freigabe-Links funktionieren:
`/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config`.
Beispiele für Caddy, Nginx Proxy Manager, Traefik und Pangolin: [docs/de/04-reverse-proxy.md](docs/de/04-reverse-proxy.md)

## Update

```bash
cd /opt/family-account-manager
sudo docker compose pull && sudo docker compose up -d
```

Oder einfach den Installer erneut ausführen – er erkennt die bestehende Installation und aktualisiert sie.
Version festlegen mit `FAM_IMAGE=ghcr.io/quadrix-hd/family-account-manager:2.0.0` in der `.env`.
Versionshinweise: [docs/de/06-update.md](docs/de/06-update.md) · Änderungen: [CHANGELOG.md](CHANGELOG.md)

> [!WARNING]
> **Noch auf v1 (Baserow)?** Nicht einfach `:latest` ziehen – das ist jetzt v2 und liest die v1-Konfiguration nicht.
> `DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3` in der v1-`.env` setzen und der
> [Migrationsanleitung](docs/de/07-migration-von-v1.md) folgen.

## Backup

Zwei sich ergänzende Wege, beide in [docs/de/03-backup-wiederherstellung.md](docs/de/03-backup-wiederherstellung.md):

- **In der App:** *Einstellungen → Backup* lädt eine `.fambak`-Datei herunter, verschlüsselt mit einer selbst gewählten Passphrase. Auf jeder Installation wiederherstellbar, unabhängig vom Server-Schlüssel.
- **Auf dem Server:** das Verzeichnis `data/` kopieren (Speicher, Bilder, Snapshots). Es ist mit `FAM_SECRET_KEY` verschlüsselt – eine Kopie der `.env` (oder nur des Schlüssels) **an einem anderen Ort** aufbewahren. Für die Wiederherstellung braucht es beides, im selben Backup sollte es nie liegen.

Zusätzlich hält die App stündliche Snapshots in `data/snapshots/` (die letzten 48).

## Konfiguration

Nur Infrastruktur-Einstellungen sind Umgebungsvariablen (in `.env`). App-Name, öffentliche URL, Standardsprache, Vollständigkeitsregeln,
Tresor-Auto-Sperre, Benutzer und 2FA werden im Browser eingestellt.

| Variable | Standard | Beschreibung |
|---|---|---|
| `FAM_SECRET_KEY` | – | **Pflicht.** 32 Zufallsbytes, Base64 (`openssl rand -base64 32`). Verschlüsselt den Speicher. Bei bestehender Installation nie ändern |
| `FAM_BIND` | `127.0.0.1` | Host-Adresse, an die der Port gebunden wird (Compose) |
| `FAM_PORT` | `3000` | Host-Port (Compose) |
| `FAM_TRUST_PROXY_HOPS` | `1` | Anzahl vorgeschalteter Reverse Proxys – für die Client-IP bei Rate-Limits. `0` = kein Proxy |
| `FAM_COOKIE_SECURE` | `auto` | `Secure`-Flag des Cookies: `auto` (bei HTTPS), `true`, `false` |
| `FAM_SESSION_MAX_AGE` | `168h` | Absolute Session-Laufzeit |
| `FAM_SESSION_IDLE` | `24h` | Leerlauf-Timeout |
| `FAM_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` (JSON-Logs, keine Geheimnisse) |
| `TZ` | `Europe/Berlin` | Zeitzone |
| `FAM_IMAGE` | `…:latest` | Docker-Image – Version festlegen, z. B. `ghcr.io/quadrix-hd/family-account-manager:2.0.0` |
| `FAM_DATA_DIR` / `FAM_LISTEN` | `/data` / `:3000` | Im Image gesetzt; nur relevant, wenn das Binary ohne Docker läuft |

Alle Optionen mit Kommentaren: [`.env.example`](.env.example) · Details: [docs/de/02-konfiguration.md](docs/de/02-konfiguration.md)

## Sicherheit auf einen Blick

- **Verschlüsselung im Ruhezustand:** der gesamte Speicher und jedes hochgeladene Bild mit AES-256-GCM (Schlüssel per HKDF-SHA256 aus `FAM_SECRET_KEY`)
- **Zero-Knowledge-Tresor:** das Master-Passwort verlässt nie den Browser; Argon2id → Schlüssel, AES-256-GCM pro Account, Wiederherstellungsschlüssel, Auto-Sperre
- **Freigabe-Links:** Schlüssel nur im `#`-Fragment (nie an den Server gesendet), der Server speichert nur einen Hash des Link-Tokens, optionale Passphrase, Geheimtext wird nach dem letzten erlaubten Abruf gelöscht
- **Login:** PBKDF2-SHA256 (600 000 Iterationen), optional TOTP mit Wiederherstellungscodes, Sperre pro IP und Benutzer, steigende Verzögerung, serverseitig widerrufbare Sessions
- **Web:** strikte CSP ohne Inline-Skripte, CSRF-Header + Origin-Prüfung, `SameSite=Strict`-Cookies, HSTS, `frame-ancestors 'none'`, `no-referrer`
- **Setup-Token:** der Einrichtungsassistent funktioniert nur mit dem Einmal-Token aus `data/setup-token`
- **Container:** distroless, ohne root (uid 65532), schreibgeschütztes Root-Dateisystem, `cap_drop: ALL`, `no-new-privileges`, Port an `127.0.0.1` gebunden
- **Audit-Log** sicherheitsrelevanter Ereignisse, keine Geheimnisse in Logs

Sicherheitslücke gefunden? Siehe [SECURITY.md](SECURITY.md).

## Migration von v1

v1 (Next.js + Baserow) lebt im [`v1`-Branch](https://github.com/quadrix-hd/family-account-manager/tree/v1) weiter.
v2 daneben installieren, im Setup-Assistenten **„Von v1 migrieren“** wählen und Baserow-URL, Token und Tabellen-IDs aus der v1-`.env` eintragen.
Die Zeilen-IDs bleiben erhalten, daher öffnet sich der Tresor mit deinem bisherigen Master-Passwort.
Schritt für Schritt: [docs/de/07-migration-von-v1.md](docs/de/07-migration-von-v1.md)

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [01 – Installation](docs/de/01-installation.md) | Installer, manuelle Installation, Deinstallation |
| [02 – Konfiguration](docs/de/02-konfiguration.md) | Umgebungsvariablen, Einstellungen in der Oberfläche, CLI-Befehle |
| [03 – Backup & Wiederherstellung](docs/de/03-backup-wiederherstellung.md) | In-App-Backups, Datenverzeichnis, Snapshots, Serverumzug |
| [04 – Reverse Proxy](docs/de/04-reverse-proxy.md) | HTTPS, Caddy, Nginx Proxy Manager, Traefik, Pangolin, SSO |
| [05 – Architektur & Sicherheit](docs/de/05-architektur-sicherheit.md) | Aufbau, Krypto-Design, Bedrohungsmodell |
| [06 – Update](docs/de/06-update.md) | Updates, Versionen festlegen, Zurückrollen |
| [07 – Migration von v1](docs/de/07-migration-von-v1.md) | Umstieg von Baserow auf v2 |

English documentation: [docs/](docs/01-installation.md)

## Projektstruktur

```
├── cmd/fam/                Einstiegspunkt und CLI (serve, healthcheck, reset-password, …)
├── internal/
│   ├── config/             Umgebungsvariablen
│   ├── crypt/              Verschlüsselung, HKDF, PBKDF2, TOTP, Tokens
│   ├── store/              Datenmodell, verschlüsselte Speicherdatei, Snapshots, Medien
│   ├── auth/               Sessions, Login-Ablauf, Rate-Limits
│   ├── httpapi/            Router, Middleware (Header, CSRF, Auth, Limits), Handler
│   ├── setup/              Setup-Token und Assistent
│   ├── migrate/            Import aus v1 (Baserow-REST-API)
│   ├── backup/             Passphrase-verschlüsselte Backups
│   ├── audit/              Audit-Log
│   └── web/                eingebettete SPA (go:embed)
├── web/                    Vite + React 19 + TypeScript + Tailwind SPA
│   └── src/lib/            API-Client, i18n, Tresor-Krypto, Import, Fachlogik
├── install.sh              Installer
├── Dockerfile              node → go → distroless
├── docker-compose.yml      Laufzeit
└── docs/                   Anleitungen (Englisch, Deutsch in docs/de/) + Screenshots
```

## Entwicklung

Voraussetzungen: Go ≥ 1.24, Node.js 22.

```bash
make run                               # baut Web + Binary, läuft auf http://127.0.0.1:3000 mit ./data

# oder mit Hot Reload für die Oberfläche:
make web                               # einmalig – go:embed braucht einen Web-Build
FAM_DATA_DIR=./data FAM_TRUST_PROXY_HOPS=0 go run ./cmd/fam serve   # Terminal 1: API auf :3000
cd web && npm run dev                  # Terminal 2: Vite auf :5173, leitet /api an :3000 weiter
```

`make test` · `make lint` · `make docker` · Mitmachen: [CONTRIBUTING.md](CONTRIBUTING.md)

## Tech-Stack

[Go](https://go.dev) (nur Standardbibliothek) · [React 19](https://react.dev) · [Vite](https://vite.dev) · TypeScript · Tailwind CSS ·
[shadcn/ui](https://ui.shadcn.com) / Radix · Lucide · [hash-wasm](https://github.com/Daninet/hash-wasm) (Argon2id) · Web Crypto API ·
[distroless](https://github.com/GoogleContainerTools/distroless) · Docker
