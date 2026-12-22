# 03 – Backup & Wartung

Alle Nutzdaten liegen in **Baserow** (Postgres + Daten-Volume mit Uploads und `.secret`). Das Dashboard ist zustandslos. Zu sichern ist dort nur die `.env`.

> **Backups enthalten sensible Familiendaten.** Verschlüsselt ablegen (GPG oder age), Dateirechte `600`, nicht unverschlüsselt in die Cloud. Den Schlüssel zum Entschlüsseln getrennt aufbewahren (z. B. im Passwortmanager).

## Tresor & Backups

Passwörter, 2FA-Secrets und geheime Notizen liegen in Baserow nur **verschlüsselt** vor. Sie sind damit auch im Backup verschlüsselt.
Zum Wiederherstellen brauchst du **zusätzlich** dein Master-Passwort oder den Wiederherstellungsschlüssel.

- Den Wiederherstellungsschlüssel **getrennt** vom Server aufbewahren (ausgedruckt, im Safe, beim Notar …).
- Sind Master-Passwort **und** Wiederherstellungsschlüssel weg, sind die Tresor-Inhalte nicht wiederherstellbar. Das ist gewollt.
- Die Zeile `vault` in der Tabelle „System“ gehört zwingend mit ins Backup. Sie liegt in der Baserow-DB und ist damit automatisch enthalten.

## Was gesichert werden muss

| Was | Wo | Wie |
|---|---|---|
| Baserow-Datenbank | Container `baserow-db` | `pg_dump` (im laufenden Betrieb) |
| Uploads (Avatare, Logos) + `.secret` | Volume `baserow_baserow_data` | tar |
| Baserow-Konfiguration inkl. `SECRET_KEY` | `infrastructure/baserow/.env` | Datei kopieren |
| Dashboard-Konfiguration | `.env` im Projektordner | Datei kopieren |

## Backup – automatisch per Skript

```bash
cd /opt/family-account-manager/infrastructure/baserow
./backup.sh                                         # → ./backups/baserow_<datum>.tar
BACKUP_DIR=/mnt/nas/backups/baserow KEEP_DAYS=30 ./backup.sh
BACKUP_GPG_RECIPIENT=du@example.com ./backup.sh     # verschlüsselt mit GPG
BACKUP_AGE_RECIPIENT=age1… ./backup.sh              # verschlüsselt mit age
```

Täglich per Cron:

```cron
15 3 * * * cd /opt/family-account-manager/infrastructure/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh >> backup.log 2>&1
```

Die Dashboard-`.env` zusätzlich sichern:

```bash
cp /opt/family-account-manager/.env /mnt/nas/backups/dashboard.env && chmod 600 /mnt/nas/backups/dashboard.env
```

## Backup – manuell (einzelne Befehle)

```bash
cd /opt/family-account-manager/infrastructure/baserow
# Datenbank
docker compose exec -T db pg_dump -U baserow -d baserow -Fc > baserow_$(date +%F).dump
# Daten-Volume
docker run --rm -v baserow_baserow_data:/data:ro -v "$PWD":/out alpine tar czf /out/baserow_data_$(date +%F).tar.gz -C /data .
# Konfiguration
cp .env baserow_$(date +%F).env
```

Alternativ, vollständig konsistent bei gestopptem Baserow (alle Volumes):

```bash
docker compose stop
docker run --rm -v baserow_pg_data:/pg:ro -v baserow_baserow_data:/data:ro -v "$PWD":/out alpine \
  tar czf /out/baserow_volumes_$(date +%F).tar.gz /pg /data
docker compose start
```

## Restore

```bash
cd /opt/family-account-manager/infrastructure/baserow
./restore.sh backups/baserow_2026-12-20_031500.tar.age     # bzw. .gpg / .tar
```

Das Skript entschlüsselt das Archiv, stoppt Baserow, spielt Datenbank und Volume zurück und startet Baserow neu. Es warnt, wenn der `SECRET_KEY` nicht zum Backup passt.

Manuell:

```bash
docker compose stop baserow
docker compose exec -T db psql -U baserow -d postgres -c "DROP DATABASE baserow WITH (FORCE);" -c "CREATE DATABASE baserow OWNER baserow;"
docker compose exec -T db pg_restore -U baserow -d baserow --no-owner < baserow_XXXX.dump
docker run --rm -v baserow_baserow_data:/data -v "$PWD":/in alpine sh -c 'find /data -mindepth 1 -delete && tar xzf /in/baserow_data_XXXX.tar.gz -C /data'
docker compose up -d
```

**Restore testen:** mindestens einmal ausprobieren, z. B. auf einer Test-VM. Ein ungetestetes Backup ist kein Backup.

## Updates

### Dashboard aktualisieren

```bash
cd /opt/family-account-manager
# neue Version einspielen (git pull bzw. ZIP entpacken, .env behalten)
docker compose build --pull
docker compose up -d
docker image prune -f
```

Wenn sich das Schema geändert hat, fehlende Felder ergänzen:

```bash
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --no-token
```

Das Dashboard ist unabhängig von Baserow. Updates des einen erfordern keinen Neustart des anderen.

### Baserow aktualisieren

1. Release Notes lesen: <https://gitlab.com/baserow/baserow/-/releases> bzw. <https://baserow.io/blog/category/release>
2. Backup erstellen: `./backup.sh`
3. In `infrastructure/baserow/.env` die Version hochsetzen: `BASEROW_VERSION=…`
4. Ausrollen:

```bash
cd /opt/family-account-manager/infrastructure/baserow
docker compose pull && docker compose up -d
docker compose logs -f baserow     # Migrationen laufen automatisch → "Baserow is now available"
```

5. Im Dashboard unter *Einstellungen* Verbindung und Schema-Prüfung kontrollieren.

**Postgres-Major-Update** (z. B. 16 → 17): nicht einfach den Image-Tag ändern. Dump erstellen, neues `pg_data`-Volume anlegen, Restore einspielen.

## Kompletter Serverumzug

**Alter Server:**

```bash
cd /opt/family-account-manager/infrastructure/baserow
./backup.sh                                   # erzeugt backups/baserow_<datum>.tar(.age/.gpg)
scp backups/baserow_*.tar* ../../.env neuer-server:/tmp/
```

**Neuer Server:**

```bash
curl -fsSL https://get.docker.com | sudo sh
# Projekt nach /opt/family-account-manager kopieren
docker network create baserow-shared
cd /opt/family-account-manager/infrastructure/baserow
# Variante 1: .env aus dem Backup übernehmen lassen (restore.sh fragt nach)
docker compose up -d db redis                  # leere DB erzeugen
./restore.sh /tmp/baserow_<datum>.tar.age
cd ../.. && cp /tmp/.env .env && chmod 600 .env
docker compose build && docker compose up -d
```

Danach: DNS/Reverse Proxy auf den neuen Server umstellen. `BASEROW_PUBLIC_URL` bleibt gleich, wenn die Domain gleich bleibt. Im Dashboard die Einstellungen prüfen.

## Wartung im Alltag

- **Logs:** `docker compose logs --tail=100 dashboard`. Das Dashboard loggt keine Account-Inhalte, nur Status und Fehlercodes.
- **Speicher:** `docker system df`, alte Images: `docker image prune`
- **Passwort ändern:** `docker compose run --rm -it dashboard node scripts/hash-password.mjs`, Hash in `.env` ersetzen, `docker compose up -d`. Alle Sitzungen werden ungültig.
- **Token rotieren:** In Baserow neuen Datenbank-Token erstellen, in `.env` eintragen, `docker compose up -d`, dann den alten Token löschen.
- **Papierkorb:** Gelöschte Zeilen liegen in Baserow standardmäßig 72 h im Papierkorb und lassen sich dort wiederherstellen.
