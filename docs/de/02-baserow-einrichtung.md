# 02 – Baserow-Einrichtung

## Variante A: Automatisch (empfohlen)

```bash
docker compose run --rm -it dashboard node scripts/setup-baserow.mjs
# oder ohne Docker, mit Node ≥ 20:
BASEROW_URL=https://baserow.example.com node scripts/setup-baserow.mjs
```

| Option | Wirkung |
|---|---|
| `--workspace "Familie"` | Workspace wählen/anlegen (Standard: erster vorhandener) |
| `--database "…"` | Anderer Datenbankname |
| `--lang de\|en` | Sprache der Tabellen- und Feldnamen (Standard `de`). Wird als `BASEROW_SCHEMA_LANG` mit ausgegeben |
| `--no-seed` | Keine Standard-Kategorien |
| `--no-token` | Keinen neuen Token erzeugen (z. B. beim erneuten Lauf) |
| `--write-env .env` | Table-IDs/Token direkt in eine Datei schreiben (nur bei Ausführung mit lokalem Node, nicht im Container) |
| `--dry-run` | Nur prüfen, nichts ändern |

Zugangsdaten gehen auch per Umgebungsvariable: `BASEROW_ADMIN_EMAIL`, `BASEROW_ADMIN_PASSWORD`.

Das Skript ist **idempotent**: Vorhandene Tabellen und Felder erkennt es und lässt sie in Ruhe, fehlende ergänzt es. Du kannst es also auch nach einem Update des Schemas erneut laufen lassen (`--no-token`). Abweichende Feldtypen ändert es nie, sondern warnt nur.

> Warum braucht das Skript dein Passwort? Tabellen und Felder lassen sich bei Baserow nur mit einem Benutzer-Login (JWT) anlegen, Datenbank-Tokens dürfen nur Zeilen bearbeiten. Das Passwort wird nur für diesen Lauf genutzt und nirgends gespeichert. Das Dashboard selbst bekommt nur den eingeschränkten Token.

### Schema-Sprache

Das Schema gibt es mit deutschen und englischen Tabellen- und Feldnamen (`name` bzw. `name_en` in `schema/baserow-schema.json`).
Welche Variante eine Installation nutzt, steht in `BASEROW_SCHEMA_LANG` (`de` oder `en`, Standard `de`).
Bestehende Installationen bleiben bei `de` und brauchen keine Änderung. Werte von Einfachauswahl-Feldern erkennt die App in beiden Sprachen.

## Variante B: Manuell

1. **Datenbank anlegen:** Im Workspace auf *+ Neu → Datenbank* klicken, Name „Family Account Manager“.
2. **Tabellen anlegen:** `Kategorien`, `Personen`, `Anbieter`, `Accounts`. Die Standardfelder „Notes“/„Active“ kannst du löschen, sie stören aber nicht.
3. **Felder anlegen.** Die Namen müssen **exakt** so lauten, sie stehen in `schema/baserow-schema.json` (englische Namen stehen dort unter `name_en`, dann `BASEROW_SCHEMA_LANG=en` setzen):

### Kategorien
| Feld | Typ |
|---|---|
| Name | Primärfeld (Einzeiliger Text) |
| Beschreibung | Langer Text |
| Icon | Einzeiliger Text (z. B. `mail`, `shopping-cart`, `tv`, `shield`, `landmark`, `building-2`, `smartphone`, `wifi`, `house`, `users`, `gamepad-2`, `folder`) |
| Farbe | Einzeiliger Text (`blue`, `sky`, `teal`, `emerald`, `lime`, `amber`, `orange`, `rose`, `pink`, `violet`, `indigo`, `slate`, `zinc`) |
| Anbieter, Accounts | entstehen automatisch als Gegenfelder der Links |

### Personen
| Feld | Typ |
|---|---|
| Name | Primärfeld |
| Personen-ID | Autonummer (optional) |
| Avatar | Datei |
| E-Mail-Adressen | Langer Text (eine pro Zeile) |
| Telefonnummer | Telefonnummer |
| Beziehung | Einzeiliger Text |
| Notizen | Langer Text |
| Accounts | Gegenfeld (automatisch) |

### Anbieter
| Feld | Typ |
|---|---|
| Name | Primärfeld |
| Website | URL |
| Login-URL | URL |
| Logo | Datei |
| Beschreibung | Langer Text |
| Notizen | Langer Text |
| Kategorie | Link zu Tabelle → **Kategorien** (Gegenfeld in Kategorien: „Anbieter“) |
| Accounts | Gegenfeld (automatisch) |

### Accounts
| Feld | Typ |
|---|---|
| Account-Name | Primärfeld (das Standard-Primärfeld „Name“ umbenennen) |
| Account-ID | Autonummer (optional) |
| Anbieter | Link → **Anbieter** (Gegenfeld: „Accounts“) |
| Login-URL | URL |
| Benutzername | Einzeiliger Text |
| Login-E-Mail | E-Mail |
| Person | Link → **Personen** (Gegenfeld: „Accounts“) |
| Kategorie | Link → **Kategorien** (Gegenfeld: „Accounts“) |
| Kunden-/Vertragsnummer | Einzeiliger Text |
| Passwortstatus | Einfachauswahl: `Bekannt`, `Unbekannt`, `Muss zurückgesetzt werden`, `Im Passwortmanager gespeichert` |
| 2FA-Status | Einfachauswahl: `Aktiv`, `Inaktiv`, `Unbekannt` |
| Accountstatus | Einfachauswahl: `Aktiv`, `Inaktiv`, `Gesperrt`, `Unbekannt`, `Wird überprüft` |
| Recovery-Methode | Langer Text |
| Passwortmanager-Verweis | Einzeiliger Text |
| Notizen | Langer Text |
| Archiviert | Boolean |
| Erstellt am | Erstellt am (mit Uhrzeit) |
| Zuletzt aktualisiert | Zuletzt geändert (mit Uhrzeit) |

### Freigaben (ab 1.1)
| Feld | Typ |
|---|---|
| Token | Primärfeld (Text) |
| Bezeichnung | Einzeiliger Text |
| Account-Zeile | Zahl (0 Nachkommastellen) |
| Chiffretext | Langer Text |
| Passphrase-Salt | Einzeiliger Text |
| Läuft ab | Datum (mit Uhrzeit) |
| Max. Aufrufe | Zahl |
| Aufrufe | Zahl |
| Widerrufen | Boolean |
| Zuletzt geöffnet | Datum (mit Uhrzeit) |
| Erstellt am | Erstellt am |

### System (ab 1.1)
| Feld | Typ |
|---|---|
| Schlüssel | Primärfeld (Text) |
| Wert | Langer Text |

Dazu kommen in **Accounts** das Feld `Tresor (verschlüsselt)` (Langer Text) und beim Passwortstatus die Option `Im Tresor gespeichert`.

> Die Felder „Tresor (verschlüsselt)“, „Chiffretext“ und die Zeile `vault` in „System“ enthalten nur verschlüsselte Daten.
> **Nicht von Hand bearbeiten.** Wird der Inhalt verändert, lässt er sich nicht mehr entschlüsseln.

**Relationen:** Beim Link-Feld „Gegenfeld in verknüpfter Tabelle erstellen“ anhaken. Wenn deine Baserow-Version die Option hat, „Mehrere Verknüpfungen erlauben“ **deaktivieren**, damit ein Account z. B. genau eine Person hat. Die App nutzt ohnehin nur den ersten Link.

> Feldnamen anders haben wollen? Dann `schema/baserow-schema.json` anpassen und das Image neu bauen. App und Setup-Skript lesen beide diese Datei.

## API-Token erstellen (manuell)

1. Oben links auf deinen Namen klicken, dann *Mein Profil/Einstellungen → Datenbank-Tokens → Token erstellen*.
2. Namen vergeben (z. B. `family-account-manager`) und den Workspace wählen.
3. **Rechte:** *Erstellen, Lesen, Aktualisieren, Löschen* jeweils nur für die Datenbank „Family Account Manager“, nicht für alle.
4. Token kopieren und in der Dashboard-`.env` als `BASEROW_API_TOKEN` eintragen.

Der Token gibt Zeilenzugriff auf genau diese Datenbank. Er bleibt serverseitig, der Browser sieht ihn nie.

## Table-IDs herausfinden

- In der Tabelle steht die ID in der URL: `…/database/<db-id>/table/<TABLE-ID>/<view-id>`
- oder im Menü der Datenbank: *⋮ → API-Dokumentation anzeigen*, dort stehen alle Tabellen mit ID.

## Werte in der Anwendung hinterlegen

In `/opt/family-account-manager/.env`:

```env
BASEROW_URL=http://baserow
BASEROW_API_TOKEN=…
BASEROW_ACCOUNTS_TABLE_ID=…
BASEROW_PERSONS_TABLE_ID=…
BASEROW_CATEGORIES_TABLE_ID=…
BASEROW_PROVIDERS_TABLE_ID=…
BASEROW_SHARES_TABLE_ID=…
BASEROW_SYSTEM_TABLE_ID=…
BASEROW_SCHEMA_LANG=de
```

Danach `docker compose up -d`. Umgebungsvariablen werden nur beim Containerstart gelesen.

## Verbindung testen

1. **Im Dashboard:** *Einstellungen* zeigt „Verbunden · xx ms“, und die Schema-Prüfung zeigt „Alles passt“.
2. **Per Kommandozeile** aus dem Dashboard-Container (prüft auch das Docker-Netz):

```bash
docker compose exec dashboard node -e "fetch(process.env.BASEROW_URL+'/api/database/rows/table/'+process.env.BASEROW_ACCOUNTS_TABLE_ID+'/?size=1',{headers:{Authorization:'Token '+process.env.BASEROW_API_TOKEN}}).then(r=>console.log(r.status))"
```

`200` = alles ok · `401` = Token falsch oder ohne Rechte · `404` = Table-ID falsch · Fehler `fetch failed` = Netzwerk/URL falsch (siehe [04](04-reverse-proxy-netzwerk.md)).

## Echte Daten

Die App arbeitet ausschließlich mit den Daten in Baserow, Demo-Daten sind nicht eingebaut. Du kannst Daten sowohl im Dashboard als auch direkt in Baserow pflegen (z. B. per CSV-Import). Das Dashboard übernimmt Änderungen spätestens nach `CACHE_TTL_SECONDS` (Standard 30 s), Änderungen über das Dashboard selbst sofort.
