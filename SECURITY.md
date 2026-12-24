# Sicherheit

## Lücke melden

Bitte **kein öffentliches Issue** öffnen. Melde Sicherheitslücken vertraulich über
[GitHub Security Advisories](https://github.com/quadrix-hd/family-account-manager/security/advisories/new).

Hilfreich sind: betroffene Version, Schritte zum Nachstellen, mögliche Auswirkung.
Du bekommst in der Regel innerhalb weniger Tage eine Rückmeldung.

## Unterstützte Versionen

Sicherheitsfixes gibt es für die jeweils neueste Version (`main`).

## Sicherheitsmodell (Kurzfassung)

- Passwörter, 2FA-Secrets und geheime Notizen werden **im Browser** verschlüsselt (Argon2id + AES-256-GCM). Server und Baserow speichern nur Chiffretext.
- Der Schlüssel eines Freigabe-Links steht ausschließlich im URL-Fragment (`#…`) und wird nie an den Server gesendet.
- Metadaten (Account-Namen, E-Mails, Personen, Notizen außerhalb des Tresors) liegen **unverschlüsselt** in Baserow – schütze Baserow, Backups und den API-Token entsprechend.
- Wer den Server kontrolliert, kann ausgelieferten JavaScript-Code manipulieren. Der Tresor schützt vor Datenbank- und Backup-Lecks, nicht vor einem kompromittierten Server.

Ausführlich: [docs/05-architektur-sicherheit.md](docs/05-architektur-sicherheit.md)
