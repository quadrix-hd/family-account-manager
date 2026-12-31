# 05 – Architektur & Sicherheit

## Aufbau

```
┌──────────────── Browser ─────────────────┐
│ React-SPA (vom Binary ausgeliefert)       │  nur Session-Cookie (HttpOnly)
│ Tresor-Krypto: Argon2id + AES-256-GCM     │  Master-Passwort verlässt nie den Browser
└────────────────────┬─────────────────────┘
                     │ HTTPS (Reverse Proxy)
┌────────────────────▼─────────────────────────────────────────┐
│ fam – ein Go-Binary, nur Standardbibliothek                   │
│  httpapi   Router, Sicherheits-Header, CSRF, Auth, Limits     │
│  auth      Sessions, Login + TOTP, Rate-Limits / Sperre       │
│  setup     Setup-Token, Einrichtungsassistent                 │
│  store     Dokument im Speicher, atomare verschlüsselte Writes│
│  backup · migrate · audit                                     │
└────────────────────┬─────────────────────────────────────────┘
                     │ AES-256-GCM (Schlüssel per HKDF aus FAM_SECRET_KEY)
            /data/store.fam · /data/media/<id> · /data/snapshots/
```

## Designentscheidungen

| Entscheidung | Begründung |
|---|---|
| **Ein Binary, keine externe Datenbank** | Familiendaten sind klein (Hunderte bis wenige Tausend Datensätze). Ein Dokument im Speicher mit atomaren Dateischreibvorgängen ist schnell, einfach zu betreiben und zu sichern und entfernt Baserow, PostgreSQL und Redis als Angriffsfläche |
| **Nur Standardbibliothek** | Keine Go-Abhängigkeiten von Dritten → minimale Lieferkette auf der Serverseite, einfache Prüfung mit `govulncheck`. Die Weboberfläche (in der die Tresor-Kryptografie läuft) nutzt npm-Pakete: Sie sind in `package-lock.json` fixiert, werden ohne Install-Skripte installiert und in der CI mit `npm audit` geprüft |
| **Eingebettete SPA** | Die Oberfläche wird mit Vite gebaut und per `go:embed` eingebettet – ein Artefakt, kein Node.js zur Laufzeit |
| **Distroless-Image** | Keine Shell, kein Paketmanager; läuft als uid 65532 mit schreibgeschütztem Root-Dateisystem |
| **Fehler als Codes** | Die API liefert nur Fehlercodes; die Oberfläche übersetzt sie (Deutsch/Englisch) |
| **IDs bleiben bei der Migration** | Der Tresor bindet jeden Geheimtext an `account:<id>`; mit den v1-Zeilen-IDs öffnet sich der Tresor unverändert |

## Verschlüsselung im Ruhezustand

```
FAM_SECRET_KEY (32 Byte)
   ├─ HKDF-SHA256 info "fam/store/v1" ─▶ Store-Schlüssel ─▶ AES-256-GCM ─▶ store.fam
   └─ HKDF-SHA256 info "fam/media/v1" ─▶ Media-Schlüssel ─▶ AES-256-GCM ─▶ media/<id>
```

- `store.fam` = Magic `FAMSTORE` + Version + 12-Byte-Zufallsnonce + AES-256-GCM-Geheimtext des JSON-Dokuments; Magic und Version sind authentifiziert (AAD).
- Jeder Schreibvorgang: Kopie → serialisieren → verschlüsseln → `store.fam.tmp` → `fsync` → `rename` → `fsync(dir)`. Ein Absturz hinterlässt nie eine halb geschriebene Datei; bei Fehlern wird die Änderung im Speicher zurückgerollt.
- Bilder nutzen denselben Umschlag mit Magic `FAMMEDIA`. Der Typ wird serverseitig erkannt (nur PNG, JPEG, WEBP, GIF, max. 5 MB); Angaben des Clients werden ignoriert.
- Stündliche Snapshots (48 behalten) sind verschlüsselte Kopien des Speichers.
- Eine exklusive Dateisperre verhindert, dass zwei Prozesse denselben Speicher schreiben.

**Schützt gegen:** gestohlene Festplatte, VM-Image oder Backup von `data/` ohne Schlüssel; andere Benutzer/Container auf dem Host, die Dateien lesen.
**Schützt nicht gegen:** Angreifer, die `.env` *und* `data/` lesen können oder den laufenden Prozess kontrollieren (der Schlüssel liegt im Speicher).

## Tresor: clientseitige Ende-zu-Ende-Verschlüsselung

Unverändert gegenüber v1 – bestehende Tresore funktionieren weiter.

```
Master-Passwort ──Argon2id (64 MiB, 3 Iter., 16-Byte-Salt)──▶ KEK ─┐
Wiederherstellungsschlüssel (256 Bit) ──HKDF-SHA256──▶ RK ─────────┤ AES-256-GCM, AAD "vault-key"
                                                                   ▼
                                     Tresorschlüssel VK (256 Bit, zufällig)
                                                                   │ AES-256-GCM, AAD "account:<ID>"
                                                                   ▼
                              { password, totp, note } pro Account → Feld "secret"
```

- Läuft komplett im Browser (Web Crypto + `hash-wasm` für Argon2id). Master-Passwort, KEK und VK verlassen nie den Browser; VK existiert nur als nicht exportierbarer `CryptoKey` im Tab. Neuladen oder Inaktivität (Auto-Sperre) sperrt den Tresor.
- Der Server speichert nur Salt, KDF-Parameter und den doppelt verpackten VK und prüft deren Format (Argon2-Parameter in sicheren Grenzen).
- Die AAD bindet jeden Umschlag an seinen Account – Geheimtexte lassen sich nicht unbemerkt zwischen Accounts vertauschen.
- Ein neues Master-Passwort verpackt nur den VK neu.

## Freigabe-Links

```
/s/<id>-<token>#<key>
        │        └─ 256-Bit-Schlüssel im URL-Fragment – wird nie an einen Server gesendet
        └─ 256-Bit-Zufallstoken – der Server speichert nur SHA-256(token)
```

- Der Browser verschlüsselt die geteilten Daten mit einem frischen Schlüssel (optional mit Passphrase über Argon2id gemischt), bevor sie hochgeladen werden.
- Öffnen ist ein `POST`, der eine Ansicht zählt – Link-Vorschauen in Messengern (per `GET`) verbrauchen keine Einmal-Links.
- Ablaufdatum ist Pflicht (max. 30 Tage), Ansichtslimit 1–100, Rate-Limit 30 Öffnungen pro 15 Minuten und IP.
- Bei der letzten erlaubten Ansicht, bei Ablauf oder Widerruf wird der Geheimtext gelöscht. Das Löschen eines Accounts widerruft seine aktiven Links.

## Authentifizierung & Sessions

- **Passwörter:** PBKDF2-HMAC-SHA256, 600 000 Iterationen, 16-Byte-Salt, Vergleich in konstanter Zeit, höchstens 2 Hashes parallel; Mindestlänge 12.
- **Zwei-Faktor-Login (optional):** TOTP (RFC 6238, 6 Stellen, ±1 Schritt) mit Replay-Schutz, 10 Einmal-Wiederherstellungscodes (als SHA-256 gespeichert). Die Challenge zwischen Passwort und Code ist einmalig, an Benutzer und IP gebunden und 5 Minuten gültig.
- **Rate-Limits:** 5 Fehlversuche pro IP und 10 pro Benutzername in 15 Minuten, dazu eine globale, steigende Verzögerung (max. 5 s) gegen verteiltes Raten. Versuche werden *vor* der Prüfung gezählt, ein Login pro IP gleichzeitig. Gleiche Limits für den TOTP-Schritt und das Setup.
- **Sessions:** 32-Byte-Zufallstoken im Cookie `fam_session` (`HttpOnly`, `SameSite=Strict`, `Secure` über HTTPS); gespeichert wird nur sein SHA-256. Leerlauf- und absolute Laufzeit, Rotation beim Login, eine Passwortänderung meldet alle anderen Sessions ab. Aktive Sessions sind in der Oberfläche sichtbar und widerrufbar.
- **Setup-Token:** Solange kein Benutzer existiert, verlangt der Setup-Endpunkt ein Zufallstoken aus `data/setup-token` (Vergleich in konstanter Zeit, Rate-Limit). Es wird nach dem Setup gelöscht.

## Web-Sicherheit

- **CSRF:** Jede zustandsändernde `/api/*`-Anfrage braucht den Header `X-FAM-Request: 1`, und ein vorhandener `Origin` muss zum Host oder zur konfigurierten öffentlichen URL passen. Zusammen mit `SameSite=Strict`-Cookies blockiert das Cross-Site-Anfragen.
- **CSP:** `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; … frame-ancestors 'none'; base-uri 'none'; object-src 'none'` – überhaupt keine Inline-Skripte (`'wasm-unsafe-eval'` braucht Argon2id in WebAssembly).
- **Header:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy` / `-Resource-Policy: same-origin`, restriktive `Permissions-Policy`, `X-Robots-Tag: noindex`, HSTS über HTTPS.
- **Eingaben:** JSON-Bodys max. 1 MB (Importe 8 MB, Uploads 6 MB), unbekannte Felder werden abgelehnt, jedes Feld validiert (Längen, http/https-URLs, E-Mails, Enums, referenzierte IDs).
- **HTTP-Server:** Header-/Lese-/Schreib-/Idle-Timeouts, 64 KB Header-Limit, sauberes Herunterfahren.
- **CSV-Export** ist gegen Formel-Injection geschützt und enthält nie Geheimnisse.

## Audit-Log

Die letzten 2000 Ereignisse liegen im (verschlüsselten) Speicher und erscheinen unter *Einstellungen → Audit-Log*: Logins (Erfolg, Fehlschlag, Sperre), Logout,
Passwort- und 2FA-Änderungen, widerrufene Sessions, Setup, Tresor-Einrichtung/-Änderungen, Freigabe-Links (erstellt, geöffnet, widerrufen),
Backups (Export/Wiederherstellung), Importe und Migration, Massenlöschung, Einstellungsänderungen. Jeder Eintrag hat Zeit, Benutzer und Client-IP – nie Geheimnisse.

## Was der Server sehen kann und was nicht

| Daten | Server (laufender Prozess) | Wer nur `data/` hat | Wer `data/` + Schlüssel hat |
|---|:-:|:-:|:-:|
| Account-Namen, E-Mails, Benutzernamen, Personen, Anbieter, Notizen | ✓ | ✗ | ✓ |
| Bilder (Avatare, Logos) | ✓ | ✗ | ✓ |
| Login-Passwort-Hashes, TOTP-Secrets | ✓ | ✗ | ✓ |
| Tresorinhalt (Passwörter, 2FA-Secrets, geheime Notizen) | ✗ | ✗ | ✗ (nur Offline-Raten gegen Argon2id) |
| Inhalt von Freigabe-Links | ✗ | ✗ | ✗ |
| Tresor-Master-Passwort, Wiederherstellungsschlüssel | ✗ | ✗ | ✗ |

## Bedrohungsmodell

| Angreifer | Ergebnis |
|---|---|
| Stiehlt ein Backup von `data/` oder die Festplatte | Sieht nur Geheimtext – ohne `FAM_SECRET_KEY` nichts |
| Hat `data/` **und** den Schlüssel | Liest Metadaten; der Tresorinhalt bleibt durch das Master-Passwort geschützt (starkes Passwort = praktisch aussichtslos) |
| Hat dein Login-Passwort, aber nicht den 2. Faktor | Bei aktivem TOTP blockiert |
| Hat dein Login (und 2FA), aber nicht das Master-Passwort | Sieht Metadaten, aber keine Passwörter |
| Rät Passwörter online | Rate-Limits, Sperre und steigende Verzögerung; das Audit-Log zeigt die Versuche |
| Erbeutet einen Freigabe-Link | Kann ihn öffnen, bis er abläuft oder verbraucht ist – kurze Laufzeit, Einmal-Links, Passphrase getrennt schicken |
| Kontrolliert den Server **dauerhaft** (root auf dem Docker-Host) | Könnte manipuliertes JavaScript ausliefern und beim nächsten Entsperren das Master-Passwort abgreifen. Jede Web-App mit E2E-Verschlüsselung hat dieses Risiko. Host aktuell halten und isolieren |
| Kompromittiert eine Build-Abhängigkeit (npm-Paket, Basis-Image) oder das veröffentlichte Image | Wie oben: manipulierter Code im Image. Version festlegen (`FAM_IMAGE`) und bewusst aktualisieren; Abhängigkeiten sind fixiert und werden in der CI geprüft |
| Malware / Keylogger auf deinem Gerät | Kann alles lesen – keine Verschlüsselung hilft |

Der Code wurde nicht extern auditiert. Er nutzt nur Standardprimitive (Go `crypto/*`, Web Crypto AES-GCM/HKDF, Argon2id) und keine selbst gebaute Kryptografie.

## Empfehlungen für den Betrieb

- Nur über HTTPS veröffentlichen, idealerweise hinter VPN oder vorgeschaltetem SSO ([04](04-reverse-proxy.md)).
- Zwei-Faktor-Login aktivieren und ein langes, einzigartiges Tresor-Master-Passwort verwenden; Wiederherstellungsschlüssel offline aufbewahren.
- `FAM_SECRET_KEY` getrennt von Backups von `data/` aufbewahren; Wiederherstellung ab und zu testen.
- Regelmäßig aktualisieren ([06](06-update.md)) und das Audit-Log ansehen.
