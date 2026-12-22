# Changelog

## 1.1.1

**Behoben (Review)**
- Redirect-Schleife zwischen `/login` und `/` nach Container-Neustart mit noch gültigem Cookie
- Avatar- und Logo-Uploads über 1 MB schlugen fehl (Server-Action-Limit jetzt 6 MB)
- Sperrte sich der Tresor während der Eingabe, gingen neue Zugangsdaten beim Speichern ohne Warnung verloren. Jetzt kommt erst der Entsperren-Dialog
- Klick auf „Entsperren“ direkt nach dem Seitenaufruf blieb wirkungslos
- Hingen Zugangsdaten an einem anderen Tresor, blieb der Editor hängen. Jetzt gibt es eine Meldung, und die Daten können überschrieben werden
- Öffentliche Seite verrutschte auf schmalen Handys

**Härtung**
- Content-Security-Policy mit `connect-src 'self'`: Eingeschleuster Code kann entschlüsselte Daten nicht an fremde Server senden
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
