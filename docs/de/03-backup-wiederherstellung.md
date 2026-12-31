# 03 – Backup & Wiederherstellung

## Was gesichert werden muss

| Was | Wo | Hinweis |
|---|---|---|
| Daten | `data/` | `store.fam` (alle Datensätze, Einstellungen, Benutzer, Audit-Log), `media/` (Avatare, Logos), `snapshots/`. Alles mit `FAM_SECRET_KEY` verschlüsselt |
| Schlüssel | `.env` → `FAM_SECRET_KEY` | Nötig, um `data/` zu entschlüsseln. **Getrennt aufbewahren** |
| Tresor-Master-Passwort / Wiederherstellungsschlüssel | im Kopf / auf Papier | Nötig für den Tresorinhalt (Passwörter, 2FA-Secrets, geheime Notizen). Liegt nirgends auf dem Server |

Faustregel: **Daten und Schlüssel nie am selben Ort.** Wer beides hat, kann alle Metadaten lesen (Accounts, E-Mail-Adressen, Personen).
Der Tresorinhalt bleibt in jedem Fall durch dein Master-Passwort geschützt.

## Methode 1 – verschlüsseltes Backup in der App (empfohlen)

*Einstellungen → Backup → Exportieren* fragt nach einer Passphrase (mindestens 12 Zeichen) und lädt `fam-backup-JJJJMMTT.fambak` herunter.

- Enthält den kompletten Datenspeicher (Datensätze, Einstellungen, Tresordaten, Benutzer, Audit-Log) und alle Bilder – **keine Sessions**.
- Verschlüsselt mit AES-256-GCM, Schlüssel per PBKDF2-SHA256 (600 000 Iterationen) aus deiner Passphrase.
- Unabhängig von `FAM_SECRET_KEY` – auf jeder Installation wiederherstellbar, z. B. nach Serververlust oder Schlüsselwechsel.
- Jeder Export landet im Audit-Log.

Datei ablegen, wo du willst (NAS, Cloud, USB-Stick), Passphrase in den Passwortmanager.

### Wiederherstellen

1. *Einstellungen → Backup → Wiederherstellen*, `.fambak`-Datei wählen, Passphrase eingeben.
2. Standardmäßig bleiben **aktuelle Benutzer und Sessions erhalten**, alles andere wird ersetzt. Mit *Benutzer einschließen* werden auch die Benutzer (inkl. Passwörter/2FA) aus dem Backup übernommen.

Sicherheitshalber vorher ein Backup des aktuellen Stands exportieren.

**Nach Totalverlust:** neu installieren ([01](01-installation.md)), den Setup-Assistenten mit einem vorläufigen Admin abschließen, dann das Backup mit *Benutzer einschließen* wiederherstellen.
Der Tresor öffnet sich mit dem alten Master-Passwort.

## Methode 2 – Datenverzeichnis sichern

`data/` bei gestopptem Container kopieren (oder auf die atomaren Schreibvorgänge vertrauen – die Speicherdatei wird immer in einem Schritt ersetzt):

```bash
cd /opt/family-account-manager
sudo docker compose stop
sudo tar -czf /backup/fam-data-$(date +%F).tar.gz data
sudo docker compose start
```

`.env` **an einem anderen Ort** sichern (oder nur den Schlüssel im Passwortmanager):

```bash
sudo grep FAM_SECRET_KEY /opt/family-account-manager/.env
```

Täglicher Cronjob (`/etc/cron.d/fam-backup`):

```cron
30 3 * * * root tar -czf /backup/fam-data-$(date +\%F).tar.gz -C /opt/family-account-manager data && find /backup -name 'fam-data-*.tar.gz' -mtime +30 -delete
```

restic, Borg oder Proxmox Backup Server funktionieren genauso – `data/` enthält nur verschlüsselte Dateien.

### Wiederherstellen

```bash
cd /opt/family-account-manager
sudo docker compose down
sudo rm -rf data && sudo tar -xzf /backup/fam-data-2026-12-31.tar.gz
sudo chown -R 65532:65532 data
# .env muss denselben FAM_SECRET_KEY enthalten wie beim Backup
sudo docker compose up -d
```

## Automatische Snapshots

Vor dem ersten Schreibvorgang jeder Stunde kopiert die App den Speicher nach `data/snapshots/store-JJJJMMTT-HH.fam` und behält die neuesten 48.
Sie schützen vor Fehlbedienung („falsche Accounts gelöscht“), nicht vor Serververlust – sie liegen im selben Verzeichnis.

Auf einen Snapshot zurückgehen:

```bash
cd /opt/family-account-manager
sudo docker compose stop
sudo cp data/store.fam data/store.fam.before-rollback
sudo cp data/snapshots/store-20261231-14.fam data/store.fam
sudo docker compose start
```

Snapshots enthalten keine Bilder; von einem alten Snapshot referenzierte Bilder können bereits gelöscht sein.

## Umzug auf einen neuen Server

1. Alter Server: `sudo docker compose stop`, `data/` und `.env` auf den neuen Server kopieren (z. B. `rsync -a`).
2. Neuer Server: Docker installieren, beides ins Installationsverzeichnis (`/opt/family-account-manager`) legen, `docker-compose.yml` herunterladen, `sudo chown -R 65532:65532 data`, `sudo docker compose up -d`.

Alternativ: In-App-Backup exportieren, auf dem neuen Server frisch installieren und wiederherstellen.
