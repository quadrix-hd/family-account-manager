# 01 – Installation

Family Account Manager v2 ist ein einzelner Container. Alle Daten liegen in einem Verzeichnis (`data/`), die Konfiguration in einer Datei (`.env`).

**Voraussetzungen**

- Linux-Server, `amd64` oder `arm64` (VM, LXC mit Docker, Raspberry Pi 4/5 …)
- Docker Engine mit Compose-Plugin – der Installer kann Docker für dich installieren
- Für Zugriff von außerhalb des Heimnetzes: eine (Sub-)Domain und ein Reverse Proxy mit HTTPS ([04 – Reverse Proxy](04-reverse-proxy.md))

Ressourcen: ca. 20 MB Image, typischerweise 20–50 MB RAM.

## Variante A – Installation mit einem Befehl (empfohlen)

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

Wer das Skript vorher lesen möchte:

```bash
curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh
less install.sh
sh install.sh
```

### Was der Installer macht

| Schritt | Details |
|---|---|
| Rechte | Läuft als root oder nutzt `sudo` |
| Docker | Prüft Docker, den Daemon und das Compose-Plugin. Fehlt Docker, fragt er, bevor er es über das offizielle Skript `get.docker.com` installiert |
| Fragen | Installationsverzeichnis (`/opt/family-account-manager`), Bind-Adresse (`127.0.0.1`), Port (`3000`, ein freier wird vorgeschlagen), Reverse Proxy ja/nein (→ `FAM_TRUST_PROXY_HOPS`), Zeitzone (vom System) |
| Dateien | Lädt `docker-compose.yml`, schreibt `.env` mit neuem `FAM_SECRET_KEY` (Modus `600`) |
| Datenverzeichnis | Legt `data/` mit Besitzer uid/gid `65532` (Container-Benutzer) und Modus `700` an |
| Start | `docker compose pull && docker compose up -d`, wartet auf `/api/health` |
| Ergebnis | Gibt den Setup-Link `http://<server>:<port>/setup?token=…` aus und erinnert an die Sicherung des Schlüssels |

**Bind-Adresse:** `127.0.0.1` heißt, nur Programme auf demselben Server (dein Reverse Proxy) erreichen die App – die sicherste Wahl.
`0.0.0.0` macht sie im ganzen Netz erreichbar; dann sollte eine Firewall nur den Reverse Proxy durchlassen
(direkt erreichbare Ports umgehen ein vorgeschaltetes SSO, und Clients können ihre IP für die Login-Sperre fälschen).

**SSH-Tunnel:** Ist die App an `127.0.0.1` gebunden und der Reverse Proxy noch nicht eingerichtet, öffnest du das Setup über einen Tunnel:

```bash
ssh -L 3000:127.0.0.1:3000 user@dein-server     # dann lokal http://127.0.0.1:3000/setup?token=… öffnen
```

### Erneut ausführen

Enthält das Verzeichnis schon eine v2-Installation, bietet der Installer ein **Update** an: Er lädt die aktuelle
`docker-compose.yml` (die alte bleibt als `docker-compose.yml.bak-<datum>`), zieht das Image und startet den Container neu.
`.env` und `data/` werden nie angefasst. Eigene Compose-Änderungen gehören in `docker-compose.override.yml` – Docker Compose lädt sie automatisch.

Enthält das Verzeichnis eine **v1**-Installation (Baserow-Variablen in `.env`), verweigert der Installer es und schlägt
`/opt/family-account-manager-v2` vor – siehe [07 – Migration von v1](07-migration-von-v1.md).

### Ohne Rückfragen

Alle Fragen lassen sich über Umgebungsvariablen beantworten. Ohne Terminal (z. B. Ansible, cloud-init) werden automatisch die Standardwerte genutzt.

| Variable | Standard | Bedeutung |
|---|---|---|
| `FAM_NONINTERACTIVE` | `0` | `1` = nie fragen |
| `FAM_DIR` | `/opt/family-account-manager` | Installationsverzeichnis |
| `FAM_BIND` | `127.0.0.1` | Bind-Adresse |
| `FAM_PORT` | `3000` | Host-Port |
| `FAM_TRUST_PROXY_HOPS` | `1` bei `127.0.0.1`, sonst `0` | Vorgeschaltete Reverse Proxys |
| `FAM_TZ` | Zeitzone des Systems | Zeitzone |
| `FAM_IMAGE` | – | Image festlegen, z. B. `ghcr.io/quadrix-hd/family-account-manager:2.0.0` |
| `FAM_INSTALL_DOCKER` | `0` | `1` = Docker ohne Rückfrage installieren, falls es fehlt |
| `FAM_REF` | `main` | Git-Branch/Tag, von dem `docker-compose.yml` geladen wird |

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh \
  | sudo FAM_NONINTERACTIVE=1 FAM_DIR=/opt/fam FAM_PORT=3000 FAM_BIND=127.0.0.1 sh
```

## Variante B – manuell mit Docker Compose

```bash
sudo mkdir -p /opt/family-account-manager && cd /opt/family-account-manager
sudo curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/docker-compose.yml
sudo curl -fsSL -o .env https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/.env.example

# Schlüssel erzeugen und Datei schützen
sudo sed -i "s|^FAM_SECRET_KEY=.*|FAM_SECRET_KEY=$(openssl rand -base64 32)|" .env
sudo chmod 600 .env

# Der Container läuft als uid/gid 65532 und muss das Datenverzeichnis besitzen
sudo mkdir -p data && sudo chown 65532:65532 data && sudo chmod 700 data

sudo docker compose up -d
sudo docker compose logs fam | grep -i setup      # oder: sudo cat data/setup-token
```

`http://127.0.0.1:3000/setup?token=<token>` öffnen.

> [!NOTE]
> **Permission denied auf `/data`?** Das Datenverzeichnis gehört nicht uid 65532. Beheben mit
> `sudo chown -R 65532:65532 data`. Alternativ den Container mit eigenem Benutzer starten: `user: "1000:1000"`
> für den Service in `docker-compose.override.yml` und `data/` entsprechend zuweisen.

### Ohne Compose

```bash
docker run -d --name fam --restart unless-stopped \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true \
  -p 127.0.0.1:3000:3000 -v /opt/fam/data:/data --env-file /opt/fam/.env \
  ghcr.io/quadrix-hd/family-account-manager:latest
```

## Der Setup-Assistent

Beim ersten Start erzeugt der Server ein zufälliges **Setup-Token**, schreibt es nach `data/setup-token` (Modus `600`) und loggt die Setup-URL einmal.
Ohne dieses Token kann niemand deine frische Installation übernehmen – auch wenn sie aus dem Internet erreichbar ist.

Der Assistent fragt nach:

1. **Sprache** des Assistenten und Standardsprache der Installation
2. **Start:** Neuinstallation oder **Migration von v1** ([07](07-migration-von-v1.md))
3. **Admin-Konto:** Benutzername und Passwort (mindestens 12 Zeichen)
4. **App:** Name und öffentliche URL (z. B. `https://accounts.example.com` – für Freigabe-Links), optional Standard-Kategorien

Nach dem Setup bist du angemeldet, die Token-Datei wird gelöscht und der Setup-Endpunkt ist dauerhaft geschlossen.
Empfohlen danach: **Tresor** einrichten (Master-Passwort + Wiederherstellungsschlüssel), **Zwei-Faktor-Login** unter
*Einstellungen → Sicherheit* aktivieren, ein erstes **Backup** erstellen ([03](03-backup-wiederherstellung.md)).

## Deinstallation

```bash
cd /opt/family-account-manager
sudo docker compose down            # stoppt und entfernt Container und Netzwerk
sudo rm -rf /opt/family-account-manager   # löscht .env UND alle Daten – unwiderruflich!
sudo docker image rm ghcr.io/quadrix-hd/family-account-manager:latest
```

Vorher ein Backup erstellen, falls du die Daten noch brauchen könntest.

## Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| Container startet neu, Log meldet `permission denied` für `/data` | `sudo chown -R 65532:65532 data` |
| Log warnt, dass `FAM_SECRET_KEY` fehlt | Der Server hat `data/secret.key` erzeugt – Schlüssel und Daten liegen zusammen. Schlüssel in die `.env` übernehmen ([02](02-konfiguration.md#fam_secret_key)) |
| `invalid_setup_token` | Aktuelles Token aus `data/setup-token` (oder aus dem Log: `docker compose logs fam`) verwenden |
| Setup-Link öffnet nicht | App an `127.0.0.1` gebunden – Reverse Proxy oder obigen SSH-Tunnel nutzen |
| Login-Schleife über HTTP | `FAM_COOKIE_SECURE=true` ohne HTTPS – auf `auto` setzen |
| Port belegt | `FAM_PORT` in `.env` ändern, dann `docker compose up -d` |
| Ausgesperrt (Passwort vergessen / 2FA-Gerät verloren) | `fam reset-password` / `fam disable-totp` bei gestopptem Container ([02](02-konfiguration.md#cli-befehle)) |
