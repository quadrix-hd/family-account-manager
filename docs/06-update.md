# 06 – Update auf eine neue Version

## Allgemeiner Ablauf

```bash
# 1. Backup (Baserow)
cd /opt/baserow && ./backup.sh        # bzw. infrastructure/baserow/backup.sh

# 2. Neue Version über die alte entpacken – .env bleibt erhalten (ist nicht im ZIP)
cd /opt && unzip -o family-account-manager-<version>.zip

# 3. Neu bauen
cd /opt/family-account-manager && docker compose build

# 4. Fehlende Tabellen/Felder in Baserow ergänzen (idempotent, ändert keine Daten)
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs --no-token

# 5. Neue Variablen aus .env.example in die .env übernehmen, dann starten
docker compose up -d
```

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
