# 05 – Architektur & Sicherheit

## Aufbau

```
┌──────────── Browser ────────────┐
│  React (Client Components)       │  nur Session-Cookie, kein Token
└───────────────┬──────────────────┘
                │ HTTPS
┌───────────────▼──────────────────────────────────────────────┐
│ Next.js 16 (App Router, Node-Runtime, standalone)             │
│  proxy.ts           → prüft Session vor jeder Route           │
│  Server Components  → rendern Seiten mit Daten                │
│  Server Actions     → CRUD/Bulk, jeweils mit Auth + zod        │
│  /api/search        → globale Suche (Command Palette)          │
│  /api/media/[name]  → authentifizierter Bild-Proxy             │
│  lib/baserow/       → Client · Mapper · Repository (+Cache)    │
└───────────────┬──────────────────────────────────────────────┘
                │ Token-Auth, nur serverseitig
┌───────────────▼──────────────┐
│ Baserow (REST API)            │ → PostgreSQL, Redis, Media-Volume
└──────────────────────────────┘
```

## Technische Entscheidungen

| Entscheidung | Begründung |
|---|---|
| **Baserow als einzige Datenquelle** | Daten sind auch ohne Dashboard in Baserow sichtbar und editierbar (CSV-Import/Export, Ansichten, Formulare). Das Dashboard hält keinen eigenen Zustand. |
| **Schema als JSON** (`schema/baserow-schema.json`) | Setup-Skript, Mapper und Schema-Prüfung nutzen dieselbe Definition. Feldnamen ändern heißt: eine Datei ändern. |
| **Setup-Skript per API** | Tabellen/Felder/Relationen/Select-Optionen/Token automatisch und idempotent. Ohne npm-Abhängigkeiten, läuft auch im Container. |
| **Snapshot-Cache im Server** | Familiendaten sind klein. Alle Stammdaten-Tabellen werden gebündelt geladen (200er-Seiten), `CACHE_TTL_SECONDS` lang gehalten und nach jedem Schreibvorgang verworfen. Suche, Filter und Statistiken laufen im Speicher, das bleibt auch bei tausenden Accounts flott. Parallele Requests teilen sich einen Ladevorgang. |
| **Kein `cacheComponents`** | Next 16 aktiviert Cache Components standardmäßig. Für eine komplett authentifizierte, dynamische Admin-App bringt das nur Komplexität. Caching passiert gezielt im Repository. |
| **Server Actions statt eigener REST-API** | Weniger Angriffsfläche und Code. Next.js prüft Origin/Host bei Actions (CSRF-Schutz). Jede Action prüft zusätzlich die Session. |
| **Select-Werte als sprachneutrale Schlüssel** | Die App arbeitet mit Schlüsseln (`active`, `known`, …). Das Repository mappt sie auf Baserow-Option-IDs und erkennt die Optionswerte auf Deutsch und Englisch. Die Anzeige übersetzt die Oberfläche. |
| **Zweisprachig ohne i18n-Bibliothek** | Typisierte Wörterbücher (`src/lib/i18n`), TypeScript erzwingt vollständige Übersetzungen. Sprache per Cookie → `APP_LOCALE` → Browsersprache. Tabellen- und Feldnamen in Baserow wahlweise Deutsch oder Englisch (`BASEROW_SCHEMA_LANG`). |
| **Link-Felder einfach** | „Person“, „Anbieter“, „Kategorie“ sind in Baserow Links. Die App behandelt sie als 1:1 (erster Link) und stellt beim Setup „keine Mehrfach-Links“ ein, sofern die Baserow-Version das unterstützt. |
| **Archivieren statt Löschen** | Boolean-Feld „Archiviert“. Archivierte Accounts fallen aus Statistiken und Listen, bleiben aber erhalten. Löschen geht trotzdem (Baserow-Papierkorb 72 h). |
| **Vollständigkeit als Regeln** | `lib/domain/completeness.ts`, pure Functions. Per `COMPLETENESS_IGNORE` lassen sich einzelne Prüfungen abschalten (z. B. „Recovery“). Login-URL gilt auch als vorhanden, wenn der Anbieter eine hat. |
| **UI: shadcn/ui-Muster auf Radix** | Die Komponenten liegen im Projekt (`components/ui`), keine Laufzeit-Abhängigkeit von einem Registry-Download. Native `<select>` in Formularen → robust, barrierearm, mobil gut bedienbar. |
| **Formulare ohne Auto-Reset** | React 19 setzt `<form action>` nach dem Absenden zurück. Bei Validierungsfehlern wären alle Eingaben weg. Deshalb wird per `onSubmit` + `startTransition` abgesendet. |

## Sicherheitskonzept

**Authentifizierung**
- Ein Admin-Login (`ADMIN_USERNAME` + scrypt-Hash, N=32768). Der Hash wird mit `scripts/hash-password.mjs` erzeugt, kein Klartext in der `.env`.
- Rate-Limit: 5 Fehlversuche pro IP in 15 Minuten. Die IP wird von rechts aus `X-Forwarded-For` gelesen (`TRUST_PROXY_HOPS`), damit Clients sie nicht fälschen können.
  Dazu kommt eine globale, steigende Verzögerung bei vielen Fehlversuchen (gegen IP-Rotation). Benutzername und Passwort werden in konstanter Zeit verglichen.
- Sitzungen werden zusätzlich serverseitig geführt (In-Memory). Abmelden widerruft sofort, ein Container-Neustart meldet alle ab.
- Session: HS256-JWT (`jose`) im `httpOnly`-, `SameSite=Lax`-Cookie, `Secure` automatisch bei HTTPS, Laufzeit `SESSION_MAX_AGE_HOURS`.
- Ein Fingerprint des Passwort-Hashes steckt im Token. Ändert sich das Passwort, werden alle Sessions ungültig.
- `next`-Parameter nach dem Login: nur relative Pfade (kein Open Redirect).

**Autorisierung (Defense in Depth)**
1. `src/proxy.ts`: ohne gültige Session nur `/login`, `/api/health` sowie die Freigabe-Seiten `/s/*` und `/api/share/open`. API antwortet mit 401, Seiten leiten auf den Login um.
2. Layout/Seiten: `requireSession()`
3. Jede Server Action: `guarded()` → `assertSession()`
4. Route Handler (`/api/search`, `/api/media`): eigene Session-Prüfung

**Daten & Secrets**
- `BASEROW_API_TOKEN` existiert nur im Server-Prozess (keine `NEXT_PUBLIC_`-Variable, `server-only`-Imports). Der Browser kommuniziert nie direkt mit Baserow.
- Der Datenbank-Token ist auf genau eine Datenbank beschränkt.
- Passwörter liegen in Baserow **nur Ende-zu-Ende-verschlüsselt** vor (siehe Krypto-Design unten).
- Eingaben werden mit zod validiert (Längen, E-Mail, URL nur http/https, Select-Werte gegen das Schema, ID-Listen begrenzt). Uploads: nur Bildtypen, max. 5 MB.
- Bild-Proxy: Dateiname per Regex geprüft, nur `image/*`, eigene CSP + `sandbox`, `nosniff`.
- Logs: nur Methode, Pfad (enthält nur IDs), Status und Baserow-Fehlercode. Keine Zeileninhalte, keine Tokens.

**HTTP-Header**: Content-Security-Policy mit **Nonce pro Anfrage** (`src/proxy.ts`): nur Skripte mit dieser Nonce laufen (`'strict-dynamic'`), eingeschleuste Inline-Skripte werden blockiert; `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`. Dazu (`next.config.ts`) `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS, restriktive `Permissions-Policy`, `X-Robots-Tag: noindex`, kein `X-Powered-By`.

**Öffentliche Pfade** (`/s/*`, `/api/share/open`): Der Proxy lässt dort nur GET bzw. genau POST auf den Share-Endpunkt zu und blockt Server Actions – sonst wäre z. B. die Login-Action über `/s/…` am vorgeschalteten SSO vorbei erreichbar.

**Container**: Non-root-User (uid 1001), `read_only`-Root-FS, `cap_drop: ALL`, `no-new-privileges`, Healthcheck, Log-Rotation. Ports standardmäßig nur auf `127.0.0.1`.

**Empfehlungen für den Betrieb**
- Nur per HTTPS und idealerweise hinter VPN oder vorgeschaltetem SSO (z. B. Pangolin-Auth, Authentik) veröffentlichen.
- Baserow-Registrierung nach dem Anlegen des Admins abschalten. Für Baserow selbst 2FA aktivieren, falls verfügbar.
- Backups verschlüsseln (siehe [03](03-backup-wartung.md)).

## Tresor: Krypto-Design (ab 1.1)

```
Master-Passwort ──Argon2id (64 MiB, 3 Iter., 16-Byte-Salt)──▶ KEK ─┐
Wiederherstellungsschlüssel (256 Bit) ──HKDF-SHA256──▶ RK ─────────┤ AES-256-GCM, AAD "vault-key"
                                                                   ▼
                                     Tresor-Schlüssel VK (256 Bit, zufällig)
                                                                   │ AES-256-GCM, AAD "account:<Zeilen-ID>"
                                                                   ▼
                              { password, totp, note } je Account → Baserow-Feld „Tresor (verschlüsselt)“
```

- Alles läuft im Browser (WebCrypto + `hash-wasm` für Argon2id). Master-Passwort, KEK und VK verlassen den Browser nie.
  Der VK liegt nur als nicht extrahierbarer `CryptoKey` im Arbeitsspeicher des Tabs. Neu laden oder Inaktivität (Auto-Lock) sperrt.
- In Baserow (Tabelle „System“, Zeile `vault`) liegen nur Salt, KDF-Parameter und der doppelt verpackte VK.
- AAD bindet jeden Umschlag an seine Account-Zeile: Ein Chiffretext lässt sich nicht unbemerkt einem anderen Account unterschieben.
- Master-Passwort ändern packt nur den VK neu, die Daten selbst werden nicht neu verschlüsselt.

**Freigabe-Links:** Für jede Freigabe wird ein eigener 256-Bit-Schlüssel erzeugt. Er steht im URL-Fragment (`#…`), das Browser
**nie** an Server senden. Optional fließt eine Passphrase per Argon2id mit ein (HKDF). Gespeichert wird nur der Chiffretext.
Abrufen per POST zählt den Aufruf (Link-Vorschauen von Messengern verbrauchen Einmal-Links nicht). Beim letzten erlaubten Aufruf,
bei Ablauf oder Widerruf wird der Chiffretext gelöscht. Eine falsche Passphrase kostet keinen weiteren Aufruf, der zweite Versuch läuft lokal.

**Ehrliche Grenzen (Bedrohungsmodell):**

| Angreifer | Ergebnis |
|---|---|
| hat ein Baserow-Backup, den API-Token oder die DB | sieht nur Chiffretext, kann offline gegen Argon2id raten. Starkes Master-Passwort = praktisch aussichtslos |
| hat dein Dashboard-Login, aber nicht das Master-Passwort | sieht Metadaten (Accounts, E-Mails), aber keine Passwörter |
| kontrolliert den Server **dauerhaft** (Root auf dem Docker-Host) | könnte manipuliertes JavaScript ausliefern und beim nächsten Entsperren das Master-Passwort abgreifen. Dieses Risiko hat jede Web-App mit E2E-Verschlüsselung (auch Bitwarden Web). Server deshalb aktuell und abgeschottet halten |
| Schadsoftware/Keylogger auf deinem PC | kann alles mitlesen, auch hier hilft keine Verschlüsselung |
| hat einen Freigabe-Link | kann ihn bis zum Ablauf bzw. Verbrauch öffnen. Kurz befristen, Einmal-Link nehmen, Passphrase getrennt schicken |

Der Code ist nicht extern auditiert. Er nutzt ausschließlich Standard-Primitive (WebCrypto AES-GCM/HKDF, Argon2id), keine Eigenbau-Krypto.

## Erweiterungsideen

- Mehrere Dashboard-Benutzer bzw. OIDC-Login (Authentik)
- Erinnerungen (z. B. „Passwort muss zurückgesetzt werden“ seit > 30 Tagen)
- Export als verschlüsseltes PDF („Notfallmappe“)
