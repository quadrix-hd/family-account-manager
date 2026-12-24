# 06 – Update auf eine neue Version

## Allgemeiner Ablauf

```bash
# 1. Backup (Baserow) – backup.sh liegt im Baserow-Ordner, siehe docs/03
cd /opt/baserow && BACKUP_AGE_RECIPIENT=age1… ./backup.sh
#    oder ohne Skript: docker compose exec -T db pg_dump -U baserow -d baserow -Fc > /root/baserow_$(date +%F).dump

# 2. Neue Version holen – .env bleibt erhalten (ist nicht im Repo)
cd /opt/family-account-manager && git pull
#    (Installation aus ZIP: neue Version über die alte entpacken: cd /opt && unzip -o family-account-manager-<version>.zip)

# 3. Neu bauen
cd /opt/family-account-manager && docker compose pull

# 4. Fehlende Tabellen/Felder in Baserow ergänzen (idempotent, ändert keine Daten)
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --no-token

# 5. Neue Variablen aus .env.example in die .env übernehmen, dann starten
docker compose up -d
```

## 1.3.0 → 1.3.1

Ab jetzt kommt das Image fertig gebaut von ghcr.io – kein `docker compose build` mehr. Einmalig umstellen:

```bash
cd /opt/family-account-manager
git pull                      # neue docker-compose.yml zeigt auf ghcr.io
docker compose pull && docker compose up -d
docker image rm family-account-manager:latest 2>/dev/null || true   # altes, lokal gebautes Image
```

Künftige Updates: `docker compose pull && docker compose up -d`.

## 1.2 → 1.3

Keine Schema-Änderungen, `setup-baserow.mjs` muss nicht laufen. Neu sind zwei optionale Variablen:

| Variable | Wirkung |
|---|---|
| `APP_LOCALE` | Standardsprache der Oberfläche (`de` oder `en`). Ohne Angabe entscheidet die Browsersprache, Fallback Englisch. Jeder Benutzer kann die Sprache selbst umschalten. |
| `BASEROW_SCHEMA_LANG` | Sprache der Tabellen- und Feldnamen in Baserow (`de` oder `en`, Standard `de`) |

Für bestehende (deutsche) Installationen ist nichts zu tun. Wer die Oberfläche fest auf Deutsch haben will, setzt `APP_LOCALE=de`.

## 1.1 → 1.2

Keine Schema-Änderungen und keine neuen Pflicht-Variablen. In `COMPLETENESS_IGNORE` sind `email` und `username`
jetzt zu `login` zusammengefasst (alte Werte funktionieren weiter).

Die Backup-Skripte haben sich geändert und gehören ins Baserow-Verzeichnis:

```bash
cp /opt/family-account-manager/infrastructure/baserow/{backup,restore}.sh /opt/baserow/
```

Sie verlangen jetzt einen Verschlüsselungs-Empfänger (`BACKUP_AGE_RECIPIENT` oder `BACKUP_GPG_RECIPIENT`), siehe [03 – Backup](03-backup-wartung.md).

## 1.0 → 1.1

**Schritt 4** legt die Tabellen **Freigaben** und **System** an, das Feld **Tresor (verschlüsselt)** in Accounts und die
Option „Im Tresor gespeichert“. Am Ende gibt das Skript zwei neue IDs aus. Diese und die neuen Optionen kommen in die `.env`:

```env
BASEROW_SHARES_TABLE_ID=…
BASEROW_SYSTEM_TABLE_ID=…
PUBLIC_URL=https://accounts.example.com     # Adresse, unter der Freigabe-Links funktionieren sollen
TRUST_PROXY_HOPS=1                          # 1 = ein Reverse Proxy (Pangolin) davor
```

Der bestehende Datenbank-Token muss nicht erneuert werden, weil er für die ganze Datenbank gilt und die neuen Tabellen damit abdeckt.

Nach dem Update sind alle Sitzungen abgemeldet (neues Sitzungsformat), du musst dich also einmal neu einloggen.

**Danach:** in der Seitenleiste auf **„Tresor einrichten“** klicken, Master-Passwort festlegen und den **Wiederherstellungsschlüssel sichern**.

**Freigabe-Links mit Pangolin-Auth:** Wenn vor dem Dashboard eine Pangolin-Authentifizierung hängt, müssen Empfänger die
Freigabe-Seite ohne Login erreichen können. Lege in der Pangolin-Ressource Regeln an, die diese Pfade **ohne Auth** durchlassen:

| Pfad | Zweck |
|---|---|
| `/s/*` | Freigabe-Seite |
| `/api/share/open` | liefert den verschlüsselten Inhalt |
| `/_next/*` | JavaScript/CSS der Seite |

Alles andere bleibt hinter Pangolin. Die Pfade selbst sind sicher: Ohne den Schlüssel im Link ist der Inhalt nicht lesbar,
der Zugriff ist rate-limitiert, und ungültige Links liefern immer dieselbe Antwort.
