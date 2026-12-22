# Changelog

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
