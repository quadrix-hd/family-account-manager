# 01 – Installation auf dem Homeserver

Voraussetzung: ein Linux-Server (Debian/Ubuntu o. ä.) mit Internetzugang. Es wird **nichts** als vorinstalliert angenommen.

## 1. Docker installieren

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER      # danach einmal ab- und wieder anmelden
docker version && docker compose version
```

> Docker umgeht `ufw`-Regeln für veröffentlichte Ports. Deshalb binden beide Stacks standardmäßig nur an `127.0.0.1`. Erreichbar sind sie dann über den Reverse Proxy (siehe [04](04-reverse-proxy-netzwerk.md)).

## 2. Projekt ablegen

```bash
sudo git clone https://github.com/quadrix-hd/family-account-manager.git /opt/family-account-manager
cd /opt/family-account-manager
```

## 3. Gemeinsames Docker-Netzwerk

Dashboard und Baserow sind **zwei unabhängige Compose-Projekte**. Sie sprechen über ein externes Netzwerk miteinander:

```bash
docker network create baserow-shared
```

## 4. Baserow starten

```bash
cd infrastructure/baserow
cp .env.example .env && chmod 600 .env
```

In `.env` setzen:

| Variable | Wert |
|---|---|
| `BASEROW_PUBLIC_URL` | Adresse im Browser, z. B. `https://baserow.example.com`. Muss exakt stimmen! |
| `SECRET_KEY` | `openssl rand -hex 32` – **nie ändern, mitsichern** |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `REDIS_PASSWORD` | `openssl rand -hex 24` |
| `BASEROW_BIND` / `BASEROW_PORT` | Standard `127.0.0.1:8080`. Läuft der Reverse Proxy auf einem anderen Host, die LAN-IP des Servers eintragen und per Firewall nur den Proxy (z. B. Newt) zulassen. |

```bash
docker compose up -d
docker compose ps                 # alle drei Container "healthy"/"running"
docker compose logs -f baserow    # warten auf "Baserow is now available" (erster Start dauert ein paar Minuten)
```

Dann im Browser `BASEROW_PUBLIC_URL` öffnen (für einen ersten Test ohne Proxy: `http://127.0.0.1:8080`, z. B. per SSH-Tunnel `ssh -L 8080:127.0.0.1:8080 server`).

**Admin-Account anlegen:** Auf der Startseite registrieren. Der **erste** registrierte Benutzer wird automatisch Instanz-Admin. Danach unter *Admin → Einstellungen* „Registrierung erlauben“ deaktivieren.

## 5. Dashboard konfigurieren

```bash
cd /opt/family-account-manager
cp .env.example .env && chmod 600 .env
docker compose pull      # fertiges Image von ghcr.io (amd64 + arm64)
```

**Login-Passwort festlegen:**

```bash
docker compose run --rm -it dashboard node scripts/hash-password.mjs
```

Die ausgegebenen Zeilen `ADMIN_PASSWORD_HASH=…` und `SESSION_SECRET=…` in die `.env` übernehmen.

**Baserow-Schema automatisch anlegen:**

```bash
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs
```

Tabellen- und Feldnamen legt das Skript standardmäßig auf Deutsch an. Für englische Namen `--lang en` anhängen
(`… setup-baserow.mjs --lang en`). Die Sprache des Schemas ist unabhängig von der Sprache der Oberfläche.

Das Skript fragt nach Baserow-E-Mail und -Passwort (werden nicht gespeichert) und legt Datenbank, sechs Tabellen, alle Felder, Relationen, Select-Optionen und die Standard-Kategorien an. Außerdem erzeugt es einen **auf diese Datenbank beschränkten Token**. Am Ende gibt es diese Werte aus:

```
BASEROW_ACCOUNTS_TABLE_ID=…
BASEROW_PERSONS_TABLE_ID=…
BASEROW_CATEGORIES_TABLE_ID=…
BASEROW_PROVIDERS_TABLE_ID=…
BASEROW_SHARES_TABLE_ID=…
BASEROW_SYSTEM_TABLE_ID=…
BASEROW_SCHEMA_LANG=de
BASEROW_API_TOKEN=…
```

→ in die `.env` des Dashboards eintragen. `BASEROW_URL` bleibt `http://baserow` (interner Name im Netz `baserow-shared`). Zusätzlich setzen:

```env
PUBLIC_URL=https://accounts.example.com   # öffentliche Adresse – für Freigabe-Links
TRUST_PROXY_HOPS=1                        # Anzahl Reverse Proxys davor (Pangolin = 1)
APP_LOCALE=de                             # optional: Standardsprache der Oberfläche (de|en)
```

Ohne `APP_LOCALE` richtet sich die Oberfläche nach der Browsersprache (Fallback Englisch). Jeder Benutzer kann die Sprache
in der Seitenleiste, in den Einstellungen und auf der Login-Seite umschalten (gespeichert per Cookie).

Optional über 180 gängige Anbieter anlegen: `docker compose run --rm dashboard node scripts/seed-providers.mjs`

Details, manuelle Einrichtung und Erklärungen: [02 – Baserow-Einrichtung](02-baserow-einrichtung.md).

## 6. Dashboard starten

```bash
docker compose up -d
docker compose ps
docker compose logs -f dashboard
```

Aufruf: `http://127.0.0.1:3000` bzw. über den Reverse Proxy. Unter **Einstellungen** zeigt die App den Verbindungsstatus und eine **Schema-Prüfung**.

## 7. Reverse Proxy / HTTPS

Beide Dienste per HTTPS veröffentlichen, z. B.:

- `https://baserow.example.com` → `http://<server>:8080`
- `https://accounts.example.com` → `http://<server>:3000`

Beispiele für Pangolin, Caddy und Nginx Proxy Manager: [04](04-reverse-proxy-netzwerk.md).

> Das Dashboard enthält sensible Daten. Nicht ohne HTTPS und nicht ohne zusätzliche Absicherung (VPN, SSO-Vorschaltung, IP-Allowlist) ins offene Internet stellen.

## 8. Backups einrichten

```bash
cd /opt/family-account-manager/infrastructure/baserow
BACKUP_AGE_RECIPIENT=age1… ./backup.sh            # Test (Schlüssel: age-keygen -o ~/age-key.txt)
crontab -e             # 15 3 * * * cd /opt/family-account-manager/infrastructure/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh >> backup.log 2>&1
```

Details und Verschlüsselung: [03 – Backup & Wartung](03-backup-wartung.md).

## Nützliche Befehle

| Zweck | Befehl |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f` |
| Neustart | `docker compose restart` |
| Stoppen | `docker compose down` (Daten bleiben in den Volumes) |
| Dashboard-Update | `docker compose pull && docker compose up -d` |
