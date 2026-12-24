# Changelog

## 1.2.0

**Sicherheit (Review mit drei Prüfern)**
- Server Actions (z. B. Login) waren über die öffentlichen Pfade `/s/*` erreichbar – damit am vorgeschalteten SSO vorbei. Der Proxy blockt dort jetzt alles außer GET bzw. dem Share-Endpunkt
- Login-Sperre ließ sich mit parallelen Anfragen umgehen (17 von 40 kamen durch). Jetzt: Fehlversuch wird vor der Prüfung gezählt, eine Anfrage pro IP gleichzeitig, max. 2 Passwort-Hashes parallel
- Open Redirect nach dem Login (`?next=/%09/evil.com`) geschlossen
- Content-Security-Policy mit Nonce pro Anfrage: eingeschleuste Inline-Skripte laufen nicht mehr
- Tresor-Parameter (Argon2) serverseitig begrenzt, IDs in allen Actions geprüft
- Beim Löschen eines Accounts werden aktive Freigaben widerrufen; Duplikate übernehmen den Status „Im Tresor gespeichert“ nicht mehr

**Behoben**
- Import: Bei Teilfehlern entstanden beim erneuten Versuch Duplikate; lokale Adressen (IP/Port, `.local`) wurden falsch zusammengefasst; übersprungene Zeilen lassen sich manuell übernehmen; große Dateien werden seitenweise angezeigt
- Vollständigkeit: „Login“ zählt jetzt E-Mail **oder** Benutzername; Passwort gilt als vorhanden, wenn es im Tresor liegt; Login-URL fällt auf die des Anbieters zurück (`COMPLETENESS_IGNORE`: `email`/`username` werden automatisch als `login` behandelt)
- Formular: Fehler beim Speichern der Zugangsdaten bleiben sichtbar, erneutes Speichern legt keinen zweiten Account an; ungültiges 2FA-Secret blockiert das Speichern
- Freigabe-Dialog, Tresor-Status bei Verbindungsfehler, Account-Namen als echte Links, Checkboxen auf Touch-Geräten sichtbar

**Backup/Restore**
- `backup.sh`/`restore.sh` finden das Datenverzeichnis über den Container (Volume-Name egal), sichern zusätzlich die Compose-Datei und verweigern unverschlüsselte Backups ohne `ALLOW_PLAINTEXT=1`
- Restore fragt bei abweichendem `SECRET_KEY` nach und bricht bei harmlosen `pg_restore`-Warnungen nicht mehr ab
- Skripte gehören ins Baserow-Verzeichnis (z. B. `/opt/baserow`), siehe docs/03

**Sonstiges**
- `seed-providers.mjs` ist im Image enthalten
- Doku: Port-Freigabe/Firewall, Caddy-Ausnahmen für Freigabe-Links, Upload-Limit für nginx, Serverumzug überarbeitet

## 1.1.1

**Behoben (Review)**
- Redirect-Schleife zwischen `/login` und `/` nach Container-Neustart mit noch gültigem Cookie
- Avatar- und Logo-Uploads über 1 MB schlugen fehl (Server-Action-Limit jetzt 6 MB)
- Sperrte sich der Tresor während der Eingabe, gingen neue Zugangsdaten beim Speichern ohne Warnung verloren. Jetzt kommt erst der Entsperren-Dialog
- Klick auf „Entsperren“ direkt nach dem Seitenaufruf blieb wirkungslos
- Hingen Zugangsdaten an einem anderen Tresor, blieb der Editor hängen. Jetzt gibt es eine Meldung, und die Daten können überschrieben werden
- Öffentliche Seite verrutschte auf schmalen Handys

**Härtung**
- Content-Security-Policy mit `connect-src 'self'` (erschwert das Abfließen von Daten an fremde Server)
- HSTS-Header
- Rate-Limit auch beim Aufruf der öffentlichen Freigabe-Seite
- Setup-Skript: Fallback, falls eine Baserow-Version Feldoptionen nicht kennt

## 1.1.0

**Neu**
- **Tresor mit Ende-zu-Ende-Verschlüsselung:** Passwort, 2FA-Secret (mit Live-Code) und geheime Notiz je Account.
  Die Verschlüsselung passiert im Browser (Argon2id + AES-256-GCM). Server, Baserow und Backups sehen nur Chiffretext.
  Dazu gibt es einen Wiederherstellungsschlüssel, Auto-Lock und einen Passwort-Generator.
- **Freigabe-Links:** Zugangsdaten per Link teilen, Ende-zu-Ende-verschlüsselt (der Schlüssel steht im `#`-Teil der URL).
  Ablaufzeit, maximale Aufrufe (z. B. Einmal-Link) und optionale Passphrase sind einstellbar. Freigaben lassen sich widerrufen, die Übersicht liegt unter „Freigaben“.
- **Import** aus Chrome/Edge/Brave, Firefox, Safari/iCloud und Bitwarden (CSV) mit Vorschau, Duplikat-Erkennung und
  verschlüsselter Übernahme der Passwörter. Die Datei wird nur im Browser verarbeitet.
- **Anbieter-Katalog** mit über 180 gängigen Diensten (Domain-Erkennung, Login-URL, Kategorie), dazu Vorschläge im Anbieter-Dialog.
- Neuer Passwortstatus „Im Tresor gespeichert“ (wird automatisch gesetzt).

**Sicherheit**
- Login-Sperre ließ sich durch einen gefälschten `X-Forwarded-For`-Header umgehen. Die IP wird jetzt von rechts gelesen
  (`TRUST_PROXY_HOPS`), zusätzlich gibt es eine globale Drosselung.
- Sitzungen werden serverseitig geführt: Abmelden widerruft sie sofort, „Alle anderen abmelden“ ist in den Einstellungen.
- Links aus Baserow-Daten werden auf http(s) beschränkt.

**Update von 1.0:** siehe [docs/06-update.md](docs/06-update.md)
