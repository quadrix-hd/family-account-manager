# 06 – Update

Bei jedem Release werden Images für `linux/amd64` und `linux/arm64` nach `ghcr.io/quadrix-hd/family-account-manager` veröffentlicht.

## Aktualisieren

```bash
cd /opt/family-account-manager
sudo docker compose pull
sudo docker compose up -d
```

Oder den Installer erneut ausführen – er erkennt die Installation, aktualisiert `docker-compose.yml` (mit `.bak`-Kopie) und das Image:

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

Änderungen am Datenformat werden beim Start automatisch migriert (der Speicher trägt eine `schemaVersion`). Die stündlichen Snapshots
in `data/snapshots/` und ein In-App-Backup vor größeren Updates sind dein Weg zurück.

## Image-Tags

| Tag | Bedeutung |
|---|---|
| `latest` | Neuestes Release (Standard) |
| `2` | Neuestes 2.x-Release |
| `2.0` | Neuestes 2.0.x-Release (nur Fehlerbehebungen) |
| `2.0.0` | Genau diese Version |
| `sha-<commit>` | Ein bestimmter Build von `main` |

Tag in `.env` festlegen für kontrollierte Updates:

```env
FAM_IMAGE=ghcr.io/quadrix-hd/family-account-manager:2.0
```

## Zurückrollen

```bash
cd /opt/family-account-manager
sudo docker compose down
sudo cp -a data data.before-rollback
# FAM_IMAGE=ghcr.io/quadrix-hd/family-account-manager:<vorherige Version> in .env
sudo docker compose up -d
```

Hat die neuere Version den Speicher bereits auf ein neueres Schema migriert, kann eine ältere Version ihn eventuell nicht öffnen. Dann den letzten Snapshot von vor dem Update
([03](03-backup-wiederherstellung.md#automatische-snapshots)) oder das In-App-Backup wiederherstellen.

## Automatische Updates

Watchtower oder diun (nur Benachrichtigung) funktionieren mit dem Image.
Für eine passwortmanager-ähnliche App empfehlen wir Benachrichtigungen plus manuelle Updates, oder einen Minor-Tag (`2.0`) für automatische Bugfix-Updates.

## Versionshinweise

### 1.x → 2.0

Eine Neuentwicklung ohne Baserow – kein In-place-Update. v2 neben v1 installieren und migrieren: [07 – Migration von v1](07-migration-von-v1.md).

> [!WARNING]
> v1-Installationen mit `:latest` müssen das v1-Image **vor** dem nächsten `docker compose pull` festlegen, sonst bekommen sie v2 mit inkompatibler Konfiguration:
> `DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3` in der v1-`.env`.

Hinweise zu älteren v1-Versionen stehen im [`v1`-Branch](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/de/06-update.md).
