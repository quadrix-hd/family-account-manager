import { defineMessages } from "../define";

/** Settings page (/settings) incl. vault settings and sessions */
export const settings = defineMessages({
  de: {
    title: "Einstellungen",
    description: "Verbindung, Schema und Darstellung",

    connection: {
      title: "Baserow-Verbindung",
      description: "Konfiguriert über Umgebungsvariablen (.env). Der API-Token verlässt nie den Server.",
      connected: (ms: number) => `Verbunden · ${ms} ms`,
      error: "Fehler",
      dataLoaded: "Daten geladen",
      cache: (s: number) => `Cache ${s} s`,
      publicUrl: "Öffentliche URL (Freigabe-Links)",
      publicUrlMissing: "– (aus Aufruf abgeleitet, PUBLIC_URL setzen!)",
      trustedProxies: "Vertrauenswürdige Proxys",
      records: "Datensätze",
      recordCounts: (accounts: number, persons: number, providers: number, categories: number) =>
        `${accounts} Accounts · ${persons} Personen · ${providers} Anbieter · ${categories} Kategorien`,
      clearCache: "Cache leeren & neu laden",
      reloaded: "Daten neu aus Baserow geladen",
    },

    schema: {
      title: "Schema-Prüfung",
      descriptionBefore: "Vergleicht die Felder in Baserow mit ",
      descriptionAfter: ".",
      allOk: "Alles passt",
      deviations: "Abweichungen",
      tableId: (id: number) => `Table-ID ${id}`,
      notConfigured: "nicht konfiguriert (Table-ID fehlt in .env)",
      wrongTypeDetail: (field: string, actual: string, expected: string) => `${field} (${actual} statt ${expected})`,
      missing: (fields: string) => `Fehlt: ${fields}`,
      wrongType: (fields: string) => `Falscher Typ: ${fields}`,
      complete: "vollständig",
      fixHint: "Fehlende Felder ergänzt das Setup-Skript automatisch:",
    },

    vault: {
      title: "Tresor (Ende-zu-Ende-Verschlüsselung)",
      description:
        "Passwörter, 2FA-Secrets und geheime Notizen werden im Browser verschlüsselt. Der Server kennt weder Master-Passwort noch Schlüssel.",
      notSetUpBefore: "Nicht eingerichtet – Setup-Skript mit ",
      notSetUpMiddle: " erneut ausführen und ",
      notSetUpAfter: " eintragen.",
      disabledBefore: "Nicht eingerichtet – ",
      disabledAfter: " fehlt in der .env.",
      unlocked: "Entsperrt",
      locked: "Gesperrt",
      uninitialized: "Noch nicht eingerichtet",
      details: (created: string, mib: number, iterations: number) =>
        `Erstellt ${created} · Argon2id ${mib} MiB / ${iterations} Iterationen · AES-256-GCM`,
      setUp: "Tresor einrichten",
      lockNow: "Jetzt sperren",
      unlock: "Entsperren",
      changePassword: "Master-Passwort ändern",
      newRecoveryKey: "Neuen Wiederherstellungsschlüssel",
      autoLockAfter: "Automatisch sperren nach",
      autoLockLabel: "Auto-Lock",
      autoLockOption: (m: number) => `${m} Min. Inaktivität`,
      changePasswordDescription: "Die gespeicherten Daten bleiben unverändert – nur der Tresor-Schlüssel wird neu verpackt.",
      passwordChanged: "Master-Passwort geändert",
      currentPassword: "Aktuelles Master-Passwort",
      newPassword: "Neues Master-Passwort",
      change: "Ändern",
      recoveryTitle: "Neuer Wiederherstellungsschlüssel",
      recoveryDescription: "Der bisherige Schlüssel wird damit ungültig.",
      confirmPassword: "Master-Passwort zur Bestätigung",
      generate: "Erzeugen",
      savedDone: "Gesichert – Fertig",
    },

    sessions: {
      title: "Aktive Sitzungen",
      description: "Abmelden widerruft eine Sitzung sofort. Ein Neustart des Containers meldet alle ab.",
      current: "Diese Sitzung",
      other: "Andere Sitzung",
      unknownBrowser: "unbekannter Browser",
      since: (ip: string, when: string) => `IP ${ip} · seit ${when}`,
      logoutOthers: "Alle anderen abmelden",
      loggedOut: (n: number) => `${n} andere Sitzung(en) abgemeldet`,
    },

    completeness: {
      title: "Vollständigkeitsregeln",
      descriptionBefore: "Einzelne Prüfungen per ",
      descriptionMiddle: " abschaltbar (z. B. ",
      descriptionAfter: ").",
      off: "aus",
      on: "aktiv",
    },

    language: {
      title: "Sprache",
      description: "Wird als Cookie im Browser gespeichert.",
      hintAfter: " in der .env legt die Standardsprache für neue Besucher fest (de oder en). Ohne Angabe gilt die Browsersprache.",
    },

    appearance: {
      title: "Darstellung",
      description: "Wird im Browser gespeichert.",
    },

    session: {
      title: "Sitzung",
      signedInAs: "Angemeldet als",
      maxAge: (h: number) => `max. ${h} h`,
      changePasswordBefore: "Passwort ändern: neuen Hash mit ",
      changePasswordAfter: " erzeugen, in die .env eintragen, Container neu starten. Alle Sitzungen werden dabei ungültig.",
    },

    footer: (version: string) => `Family Account Manager v${version} · Daten in Baserow · keine Passwörter gespeichert`,
  },
  en: {
    title: "Settings",
    description: "Connection, schema and appearance",

    connection: {
      title: "Baserow connection",
      description: "Configured via environment variables (.env). The API token never leaves the server.",
      connected: (ms: number) => `Connected · ${ms} ms`,
      error: "Error",
      dataLoaded: "Data loaded",
      cache: (s: number) => `Cache ${s} s`,
      publicUrl: "Public URL (share links)",
      publicUrlMissing: "– (derived from the request, set PUBLIC_URL!)",
      trustedProxies: "Trusted proxies",
      records: "Records",
      recordCounts: (accounts: number, persons: number, providers: number, categories: number) =>
        `${accounts} ${accounts === 1 ? "account" : "accounts"} · ${persons} ${persons === 1 ? "person" : "people"} · ` +
        `${providers} ${providers === 1 ? "provider" : "providers"} · ${categories} ${categories === 1 ? "category" : "categories"}`,
      clearCache: "Clear cache & reload",
      reloaded: "Data reloaded from Baserow",
    },

    schema: {
      title: "Schema check",
      descriptionBefore: "Compares the fields in Baserow with ",
      descriptionAfter: ".",
      allOk: "All good",
      deviations: "Deviations",
      tableId: (id: number) => `Table ID ${id}`,
      notConfigured: "not configured (table ID missing in .env)",
      wrongTypeDetail: (field: string, actual: string, expected: string) => `${field} (${actual} instead of ${expected})`,
      missing: (fields: string) => `Missing: ${fields}`,
      wrongType: (fields: string) => `Wrong type: ${fields}`,
      complete: "complete",
      fixHint: "The setup script adds missing fields automatically:",
    },

    vault: {
      title: "Vault (end-to-end encryption)",
      description:
        "Passwords, 2FA secrets and secret notes are encrypted in the browser. The server knows neither the master password nor the key.",
      notSetUpBefore: "Not set up – run the setup script again with ",
      notSetUpMiddle: " and enter ",
      notSetUpAfter: ".",
      disabledBefore: "Not set up – ",
      disabledAfter: " is missing in the .env file.",
      unlocked: "Unlocked",
      locked: "Locked",
      uninitialized: "Not set up yet",
      details: (created: string, mib: number, iterations: number) =>
        `Created ${created} · Argon2id ${mib} MiB / ${iterations} iterations · AES-256-GCM`,
      setUp: "Set up vault",
      lockNow: "Lock now",
      unlock: "Unlock",
      changePassword: "Change master password",
      newRecoveryKey: "New recovery key",
      autoLockAfter: "Lock automatically after",
      autoLockLabel: "Auto-lock",
      autoLockOption: (m: number) => `${m} min of inactivity`,
      changePasswordDescription: "Your stored data stays unchanged – only the vault key is re-wrapped.",
      passwordChanged: "Master password changed",
      currentPassword: "Current master password",
      newPassword: "New master password",
      change: "Change",
      recoveryTitle: "New recovery key",
      recoveryDescription: "This invalidates the previous key.",
      confirmPassword: "Master password to confirm",
      generate: "Generate",
      savedDone: "Saved – done",
    },

    sessions: {
      title: "Active sessions",
      description: "Signing out revokes a session immediately. Restarting the container signs everyone out.",
      current: "This session",
      other: "Other session",
      unknownBrowser: "unknown browser",
      since: (ip: string, when: string) => `IP ${ip} · since ${when}`,
      logoutOthers: "Sign out all others",
      loggedOut: (n: number) => `${n} other ${n === 1 ? "session" : "sessions"} signed out`,
    },

    completeness: {
      title: "Completeness rules",
      descriptionBefore: "Individual checks can be disabled via ",
      descriptionMiddle: " (e.g. ",
      descriptionAfter: ").",
      off: "off",
      on: "on",
    },

    language: {
      title: "Language",
      description: "Stored as a cookie in the browser.",
      hintAfter: " in the .env file sets the default language for new visitors (de or en). If unset, the browser language is used.",
    },

    appearance: {
      title: "Appearance",
      description: "Stored in the browser.",
    },

    session: {
      title: "Session",
      signedInAs: "Signed in as",
      maxAge: (h: number) => `max. ${h} h`,
      changePasswordBefore: "Change password: generate a new hash with ",
      changePasswordAfter: ", put it in the .env file and restart the container. This invalidates all sessions.",
    },

    footer: (version: string) => `Family Account Manager v${version} · data in Baserow · no passwords stored`,
  },
});
