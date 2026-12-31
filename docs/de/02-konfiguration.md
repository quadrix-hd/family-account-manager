# 02 – Konfiguration

v2 trennt zwei Arten von Einstellungen:

- **Infrastruktur** (Schlüssel, Netzwerk, Proxy, Cookies, Sessions, Logging) → Umgebungsvariablen in `.env`
- **Anwendung** (App-Name, öffentliche URL, Standardsprache, Vollständigkeitsregeln, Tresor-Auto-Sperre, Benutzer, 2FA) → im Browser, verschlüsselt im Datenspeicher

Nach Änderungen an `.env` mit `docker compose up -d` übernehmen (Compose erstellt den Container neu).

## Umgebungsvariablen

| Variable | Standard | Beschreibung |
|---|---|---|
| [`FAM_SECRET_KEY`](#fam_secret_key) | – | **Im Betrieb Pflicht.** 32 Zufallsbytes, Base64 (Standard oder URL-sicher) |
| `FAM_BIND` | `127.0.0.1` | Nur Compose: Host-Adresse, an die der Port gebunden wird |
| `FAM_PORT` | `3000` | Nur Compose: Host-Port |
| [`FAM_TRUST_PROXY_HOPS`](#fam_trust_proxy_hops) | `1` | Anzahl vorgeschalteter Reverse Proxys |
| [`FAM_COOKIE_SECURE`](#fam_cookie_secure) | `auto` | `auto`, `true` oder `false` |
| `FAM_SESSION_MAX_AGE` | `168h` | Absolute Session-Laufzeit (Go-Dauer: `12h`, `30m`, `720h`) |
| `FAM_SESSION_IDLE` | `24h` | Session läuft nach dieser Zeit ohne Aktivität ab |
| `FAM_LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error`. JSON-Logs auf stdout, nie mit Passwörtern, Tokens oder Query-Strings |
| `TZ` | `Europe/Berlin` | Zeitzone (IANA-Name) |
| `FAM_IMAGE` | `ghcr.io/quadrix-hd/family-account-manager:latest` | Nur Compose: Image – Version festlegen für kontrollierte Updates |
| `FAM_DATA_DIR` | `/data` | Datenverzeichnis (im Image gesetzt) |
| `FAM_LISTEN` | `:3000` | Listen-Adresse im Container (im Image gesetzt) |

### `FAM_SECRET_KEY`

Der Hauptschlüssel für die Verschlüsselung im Ruhezustand. Daraus werden per HKDF-SHA256 zwei Schlüssel abgeleitet – für die Speicherdatei und für hochgeladene Bilder.

```bash
openssl rand -base64 32
# oder mit dem Image selbst:
docker run --rm ghcr.io/quadrix-hd/family-account-manager:latest gen-key
```

- **Getrennt von `data/` sichern.** Ein Backup von `data/` ist ohne Schlüssel nutzlos; Schlüssel und Daten zusammen geben alles außer dem Tresorinhalt preis.
- **Nie ändern** bei einer bestehenden Installation – der Speicher lässt sich dann nicht mehr entschlüsseln. Für einen neuen Schlüssel: In-App-Backup exportieren, mit neuem Schlüssel neu installieren, Backup wiederherstellen.
- **Fehlt er**, erzeugt der Server einen Schlüssel in `data/secret.key` (Modus `600`) und die Oberfläche zeigt eine Warnung, weil Schlüssel und Daten dann am selben Ort (und in denselben Backups) liegen. Beheben: Wert aus `data/secret.key` als `FAM_SECRET_KEY` in `.env` eintragen, `docker compose up -d`, prüfen, dass alles läuft, dann `data/secret.key` löschen.

### `FAM_TRUST_PROXY_HOPS`

Bestimmt, wie die Client-IP ermittelt wird. Davon hängen die Rate-Limits für Login, TOTP, Setup und Freigabe-Links, die Session-Liste und das Audit-Log ab.
Die App nimmt die Adresse, die *n* Einträge von **rechts** in `X-Forwarded-For` steht – ein Client kann sie also nicht mit einem eigenen Header fälschen.

| Aufbau | Wert |
|---|---|
| Kein Proxy, direkter Zugriff | `0` |
| Caddy, Nginx Proxy Manager, Traefik davor | `1` |
| Pangolin (Traefik → Newt-Tunnel) | `1` |
| Cloudflare (proxied) → Caddy | `2` |

Ein zu hoher Wert erlaubt gefälschte IPs; ein zu niedriger lässt alle Nutzer mit der IP des Proxys erscheinen (und sich gegenseitig aussperren).

### `FAM_COOKIE_SECURE`

`auto` setzt das Session-Cookie auf `Secure`, wenn die Anfrage per HTTPS kam – direkt oder mit `X-Forwarded-Proto: https` von einem vertrauenswürdigen Proxy.
`true` erzwingt es, `false` nur für lokale Tests über HTTP. Mit `true` und reinem HTTP funktioniert der Login nicht (der Browser verwirft das Cookie).

## Einstellungen im Browser

| Wo | Was |
|---|---|
| *Einstellungen → Allgemein* | App-Name, öffentliche URL (für Freigabe-Links), ignorierte Vollständigkeitsprüfungen, Tresor-Auto-Sperre |
| *Einstellungen → Sicherheit* | Passwort ändern (meldet alle anderen Sessions ab), Zwei-Faktor-Login (TOTP + 10 Wiederherstellungscodes), aktive Sessions |
| *Einstellungen → Tresor* | Tresor einrichten, Master-Passwort ändern, neuer Wiederherstellungsschlüssel |
| *Einstellungen → Sprache* | Standardsprache der Installation (jeder Nutzer kann in der Seitenleiste umschalten) |
| *Einstellungen → Backup* | Verschlüsseltes Backup herunterladen / wiederherstellen ([03](03-backup-wiederherstellung.md)) |
| *Einstellungen → Migration* | Import aus einer v1-Installation ([07](07-migration-von-v1.md)) |
| *Einstellungen → Audit-Log* | Sicherheitsrelevante Ereignisse (neueste zuerst) |

## CLI-Befehle

Das `fam`-Binary hat einige Wartungsbefehle. Der laufende Server hält eine exklusive Sperre auf den Speicher,
daher laufen Befehle, die Daten ändern, bei **gestopptem** Container:

```bash
cd /opt/family-account-manager
sudo docker compose stop
sudo docker compose run --rm fam reset-password admin   # gibt ein neues Zufallspasswort aus
sudo docker compose run --rm fam disable-totp admin     # schaltet den Zwei-Faktor-Login für diesen Benutzer ab
sudo docker compose up -d
```

| Befehl | Zweck |
|---|---|
| `fam serve` | Server starten (Standard) |
| `fam healthcheck` | Prüft `/api/health` auf localhost – für den Docker-Healthcheck |
| `fam reset-password <user>` | Setzt ein neues Zufallspasswort und gibt es aus |
| `fam disable-totp <user>` | Deaktiviert TOTP für einen Benutzer (Authenticator verloren) |
| `fam gen-key` | Gibt einen neuen zufälligen `FAM_SECRET_KEY` aus |

Das Zurücksetzen des Login-Passworts betrifft den Tresor **nicht** – das Tresor-Master-Passwort lässt sich nicht zurücksetzen, nur über den Wiederherstellungsschlüssel ersetzen.

## Eigene Compose-Anpassungen

`docker-compose.yml` nicht bearbeiten – der Installer ersetzt sie bei Updates. Stattdessen daneben `docker-compose.override.yml` anlegen:

```yaml
services:
  fam:
    networks: [default, proxy]     # z. B. dem Netzwerk des Reverse Proxys beitreten
networks:
  proxy:
    external: true
```

Docker Compose lädt die Override-Datei automatisch.
