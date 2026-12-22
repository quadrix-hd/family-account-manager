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
| **Snapshot-Cache im Server** | Familiendaten sind klein. Alle vier Tabellen werden gebündelt geladen (200er-Seiten), `CACHE_TTL_SECONDS` lang gehalten und nach jedem Schreibvorgang verworfen. Suche, Filter und Statistiken laufen im Speicher, das bleibt auch bei tausenden Accounts flott. Parallele Requests teilen sich einen Ladevorgang. |
| **Kein `cacheComponents`** | Next 16 aktiviert Cache Components standardmäßig. Für eine komplett authentifizierte, dynamische Admin-App bringt das nur Komplexität. Caching passiert gezielt im Repository. |
| **Server Actions statt eigener REST-API** | Weniger Angriffsfläche und Code. Next.js prüft Origin/Host bei Actions (CSRF-Schutz). Jede Action prüft zusätzlich die Session. |
| **Select-Werte als Text, IDs intern** | Die App arbeitet mit lesbaren Werten (`"Aktiv"`). Das Repository mappt auf Baserow-Option-IDs und lädt die Feldmetadaten bei Bedarf nach. |
| **Link-Felder einfach** | „Person“, „Anbieter“, „Kategorie“ sind in Baserow Links. Die App behandelt sie als 1:1 (erster Link) und stellt beim Setup „keine Mehrfach-Links“ ein, sofern die Baserow-Version das unterstützt. |
| **Archivieren statt Löschen** | Boolean-Feld „Archiviert“. Archivierte Accounts fallen aus Statistiken und Listen, bleiben aber erhalten. Löschen geht trotzdem (Baserow-Papierkorb 72 h). |
| **Vollständigkeit als Regeln** | `lib/domain/completeness.ts`, pure Functions. Per `COMPLETENESS_IGNORE` lassen sich einzelne Prüfungen abschalten (z. B. „Benutzername“, wenn meist per E-Mail eingeloggt wird). Login-URL gilt auch als vorhanden, wenn der Anbieter eine hat. |
| **UI: shadcn/ui-Muster auf Radix** | Die Komponenten liegen im Projekt (`components/ui`), keine Laufzeit-Abhängigkeit von einem Registry-Download. Native `<select>` in Formularen → robust, barrierearm, mobil gut bedienbar. |
| **Formulare ohne Auto-Reset** | React 19 setzt `<form action>` nach dem Absenden zurück. Bei Validierungsfehlern wären alle Eingaben weg. Deshalb wird per `onSubmit` + `startTransition` abgesendet. |

## Sicherheitskonzept

**Authentifizierung**
- Ein Admin-Login (`ADMIN_USERNAME` + scrypt-Hash, N=32768). Der Hash wird mit `scripts/hash-password.mjs` erzeugt, kein Klartext in der `.env`.
- Rate-Limit: 5 Fehlversuche pro IP in 15 Minuten. Benutzername und Passwort werden in konstanter Zeit verglichen.
- Session: HS256-JWT (`jose`) im `httpOnly`-, `SameSite=Lax`-Cookie, `Secure` automatisch bei HTTPS, Laufzeit `SESSION_MAX_AGE_HOURS`.
- Ein Fingerprint des Passwort-Hashes steckt im Token. Ändert sich das Passwort, werden alle Sessions ungültig.
- `next`-Parameter nach dem Login: nur relative Pfade (kein Open Redirect).

**Autorisierung (Defense in Depth)**
1. `src/proxy.ts`: ohne gültige Session nur `/login` und `/api/health`. API antwortet mit 401, Seiten leiten auf den Login um.
2. Layout/Seiten: `requireSession()`
3. Jede Server Action: `guarded()` → `assertSession()`
4. Route Handler (`/api/search`, `/api/media`): eigene Session-Prüfung

**Daten & Secrets**
- `BASEROW_API_TOKEN` existiert nur im Server-Prozess (keine `NEXT_PUBLIC_`-Variable, `server-only`-Imports). Der Browser kommuniziert nie direkt mit Baserow.
- Der Datenbank-Token ist auf genau eine Datenbank beschränkt.
- **Keine Passwörter in Baserow**, nur Passwortstatus und Passwortmanager-Verweis.
- Eingaben werden mit zod validiert (Längen, E-Mail, URL nur http/https, Select-Werte gegen das Schema, ID-Listen begrenzt). Uploads: nur Bildtypen, max. 5 MB.
- Bild-Proxy: Dateiname per Regex geprüft, nur `image/*`, eigene CSP + `sandbox`, `nosniff`.
- Logs: nur Methode, Pfad (enthält nur IDs), Status und Baserow-Fehlercode. Keine Zeileninhalte, keine Tokens.

**HTTP-Header** (`next.config.ts`): `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`, restriktive `Permissions-Policy`, `X-Robots-Tag: noindex`, kein `X-Powered-By`.

**Container**: Non-root-User (uid 1001), `read_only`-Root-FS, `cap_drop: ALL`, `no-new-privileges`, Healthcheck, Log-Rotation. Ports standardmäßig nur auf `127.0.0.1`.

**Empfehlungen für den Betrieb**
- Nur per HTTPS und idealerweise hinter VPN oder vorgeschaltetem SSO (z. B. Pangolin-Auth, Authentik) veröffentlichen.
- Baserow-Registrierung nach dem Anlegen des Admins abschalten. Für Baserow selbst 2FA aktivieren, falls verfügbar.
- Backups verschlüsseln (siehe [03](03-backup-wartung.md)).

## Erweiterungsideen

- Mehrere Dashboard-Benutzer bzw. OIDC-Login (Authentik)
- Erinnerungen (z. B. „Passwort muss zurückgesetzt werden“ seit > 30 Tagen)
- Export als verschlüsseltes PDF („Notfallmappe“)
