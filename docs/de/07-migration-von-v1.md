# 07 – Migration von v1 (Baserow)

v2 ersetzt Baserow durch einen eigenen verschlüsselten Speicher. Die Migration kopiert alles aus deiner v1-Baserow-Datenbank nach v2,
**während v1 unverändert weiterläuft** – du kannst sie beliebig oft ausprobieren und umstellen, wenn alles passt.

| Wird migriert | Wird nicht migriert |
|---|---|
| Accounts (inkl. archivierter), Personen mit Avataren, Anbieter mit Logos, Kategorien | Aktive Freigabe-Links – in v2 neu erstellen |
| Tresor (Metadaten + alle verschlüsselten Account-Secrets) – öffnet sich mit deinem **bisherigen Master-Passwort und Wiederherstellungsschlüssel** | Der v1-Login (`ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH`) – im Assistenten legst du einen neuen Admin an |
| Originale Zeilen-IDs (nötig für den Tresor) | v1-Einstellungen aus `.env` (`APP_NAME`, `PUBLIC_URL`, `APP_LOCALE`, `COMPLETENESS_IGNORE`) – im Assistenten/den Einstellungen setzen |

## 1. v1 vorbereiten

1. v1 auf die letzte Version **1.3.2** aktualisieren (sie fixiert das v1-Image auf `:1.3`) (siehe [v1-Update-Anleitung](https://github.com/quadrix-hd/family-account-manager/blob/v1/docs/de/06-update.md)).
2. **v1-Image festlegen**, denn `:latest` zeigt jetzt auf v2. In der v1-`.env`:

   ```env
   DASHBOARD_IMAGE=ghcr.io/quadrix-hd/family-account-manager:1.3
   ```

3. Baserow-Backup erstellen (`backup.sh`, siehe v1-Doku) – sicher ist sicher.
4. Aus der v1-`.env` notieren:

   ```bash
   grep -E '^BASEROW_(URL|API_TOKEN|SCHEMA_LANG|.*_TABLE_ID)=' /opt/family-account-manager/.env
   ```

   Du brauchst `BASEROW_API_TOKEN`, die Tabellen-IDs für Accounts, Personen, Kategorien, Anbieter und System (Tresor) sowie `BASEROW_SCHEMA_LANG` (`de` oder `en`).

Baserow laufen lassen, bis die Migration abgeschlossen ist.

## 2. v2 neben v1 installieren

```bash
curl -fsSL https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/install.sh | sh
```

Der Installer erkennt das v1-Verzeichnis und schlägt `/opt/family-account-manager-v2` vor. Belegt v1 Port 3000, schlägt er den nächsten freien vor (z. B. `3001`).

## 3. Baserow für den v2-Container erreichbar machen

Der v2-Server holt die Daten über die Baserow-REST-API, also muss **der Container** Baserow erreichen. Eine Variante wählen:

**a) Gemeinsames Docker-Netzwerk (gleicher Host, empfohlen).** v1 nutzt das Netzwerk `baserow-shared`, in dem Baserow als `http://baserow` erreichbar ist.
v2 vorübergehend mit der Migrations-Override-Datei starten:

```bash
cd /opt/family-account-manager-v2
sudo curl -fsSLO https://raw.githubusercontent.com/quadrix-hd/family-account-manager/main/docker-compose.migrate.yml
sudo docker compose -f docker-compose.yml -f docker-compose.migrate.yml up -d
```

Baserow-URL für den Assistenten: `http://baserow`

**b) Über eine URL.** Läuft Baserow auf einem anderen Host oder hat eine Domain: z. B. `https://baserow.example.com` oder `http://192.168.1.20:8080`.
`http://127.0.0.1:8080` funktioniert **nicht** – im Container ist `127.0.0.1` der Container selbst.
Liegt Baserow hinter einem SSO, muss der API-Pfad `/api/*` mit dem Token erreichbar sein.

Bilder (Avatare/Logos) werden über die Medien-URLs von Baserow geladen. Fehlen sie nach der Migration, prüfen, ob die
`BASEROW_PUBLIC_URL` von Baserow auch aus dem v2-Container erreichbar ist.

## 4. Migration im Setup-Assistenten

Den vom Installer ausgegebenen Setup-Link öffnen und **„Von v1 migrieren“** wählen:

| Feld | Wert |
|---|---|
| Baserow-URL | `http://baserow` (Variante a) oder deine URL (Variante b) |
| Token | `BASEROW_API_TOKEN` aus der v1-`.env` |
| Tabellen-IDs | `BASEROW_ACCOUNTS_TABLE_ID`, `…_PERSONS_…`, `…_CATEGORIES_…`, `…_PROVIDERS_…`, `…_SYSTEM_…` |
| Schema-Sprache | `BASEROW_SCHEMA_LANG` (`de` bei Installationen vor 1.3 oder ohne `--lang en`) |

Danach den neuen Admin anlegen und den Assistenten abschließen. Er zeigt, wie viele Accounts, Personen, Kategorien, Anbieter und Bilder importiert wurden und ob der Tresor gefunden wurde.

Setup schon abgeschlossen? *Einstellungen → Migration* bietet denselben Import, solange noch keine Accounts existieren (oder ausdrücklich mit *bestehende Daten ersetzen*).

## 5. Prüfen

- Stichproben bei Accounts, Personen, Anbietern, Kategorien und Bildern.
- **Tresor entsperren** mit dem bisherigen Master-Passwort und einige Passwörter und 2FA-Codes öffnen.
- Öffentliche URL, Sprache und Vollständigkeitsregeln unter *Einstellungen → Allgemein* setzen.
- Zwei-Faktor-Login unter *Einstellungen → Sicherheit* aktivieren.
- Ein erstes **Backup** erstellen ([03](03-backup-wiederherstellung.md)).

## 6. Umstellen

1. Zurück zum normalen Stack (ohne Baserow-Netzwerk):

   ```bash
   cd /opt/family-account-manager-v2
   sudo docker compose up -d --remove-orphans
   ```

2. Reverse Proxy auf den v2-Port umstellen (und SSO-Ausnahmen anpassen: `/s/*`, `/api/public/*`, `/assets/*`, `/favicon.svg`, `/theme-init.js`, `/api/config` – siehe [04](04-reverse-proxy.md)).
3. Noch benötigte Freigabe-Links neu erstellen.
4. v1 und Baserow stoppen:

   ```bash
   cd /opt/family-account-manager && sudo docker compose down
   cd /opt/baserow && sudo docker compose down        # wo deine Baserow-Compose-Datei liegt
   ```

5. Das letzte Baserow-Backup eine Weile aufheben, dann v1, Baserow und deren Volumes löschen.

v2 im alten Verzeichnis gewünscht? Beide stoppen, `/opt/family-account-manager` wegverschieben, `/opt/family-account-manager-v2` in `/opt/family-account-manager` umbenennen, `docker compose up -d`.

## Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| Connection refused / Timeout | Baserow aus dem Container nicht erreichbar – URL (kein `127.0.0.1`) und Netzwerk prüfen (`docker network inspect baserow-shared`) |
| `400 Bad Request` von Baserow | Baserow lehnt den Hostnamen ab – in Baserow zu `BASEROW_EXTRA_ALLOWED_HOSTS` hinzufügen |
| 401 | Token falsch oder gelöscht |
| 404 | Falsche Tabellen-ID |
| Felder fehlen / leer | Falsche Schema-Sprache – die andere probieren |
| Tresor öffnet sich nicht | Die System-Tabellen-ID fehlte, die Tresor-Metadaten wurden nicht importiert – Migration mit *bestehende Daten ersetzen* wiederholen |
