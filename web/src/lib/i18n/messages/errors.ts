import { defineMessages } from "../define";

/** Error and result messages of server actions, validation texts and backend (Baserow/config) errors. */
export const errors = defineMessages({
  de: {
    notSignedIn: "Nicht angemeldet. Bitte neu einloggen.",
    invalidInput: (details: string) => `Ungültige Eingabe: ${details}`,
    unknown: "Unbekannter Fehler",
    generic: "Fehler",
    unexpectedLoad: "Unerwarteter Fehler beim Laden.",
    checkMarkedFields: "Bitte die markierten Felder prüfen.",
    checkInput: "Bitte Eingaben prüfen.",
    accountNotFound: "Account nicht gefunden",
    noChangeSelected: "Keine Änderung gewählt",
    categoryExists: "Kategorie existiert bereits",

    validation: {
      invalid: "Ungültiger Wert",
      tooLong: (max: number) => `maximal ${max} Zeichen`,
      nameRequired: "Bitte einen Namen angeben",
      nameTaken: "Name bereits vergeben",
      invalidUrl: "Keine gültige URL",
      invalidEmail: "Keine gültige E-Mail-Adresse",
      invalidEmails: "Mindestens eine E-Mail-Adresse ist ungültig",
      invalidPhone: "Ungültige Telefonnummer",
      nothingSelected: "Nichts ausgewählt",
      tooMany: (max: number) => `Maximal ${max} Einträge auf einmal`,
      invalidCiphertext: "Ungültiger Chiffretext",
    },

    image: {
      tooLarge: "Bild ist größer als 5 MB",
      wrongType: "Nur PNG, JPG, WebP, GIF oder SVG erlaubt",
      uploadFailed: "Bild-Upload zu Baserow fehlgeschlagen. Alternativ das Bild direkt in Baserow hochladen.",
    },

    login: {
      notConfigured: (vars: string) => `Login nicht konfiguriert: ${vars} fehlt/ungültig.`,
      tooManyAttempts: (minutes: number) => `Zu viele Fehlversuche. Bitte in ${minutes} Min. erneut versuchen.`,
      inProgress: "Anmeldung läuft bereits – bitte kurz warten.",
      invalidCredentials: "Benutzername oder Passwort falsch.",
    },

    vault: {
      alreadyExists: "Es existiert bereits ein Tresor.",
      missing: "Kein Tresor vorhanden.",
      mismatch: "Tresor passt nicht.",
    },

    baserow: {
      unreachable: "Baserow ist nicht erreichbar. Läuft der Container und stimmt BASEROW_URL?",
      unauthorized: "Baserow lehnt den API-Token ab (ungültig oder fehlende Rechte).",
      notFound: "Datensatz oder Tabelle in Baserow nicht gefunden (Table-IDs prüfen).",
      rejected: (detail: string) => `Baserow hat die Eingabe abgelehnt: ${detail}`,
      other: (status: number, code: string) => `Baserow-Fehler (${status}${code ? ", " + code : ""}).`,
    },

    config: {
      incomplete: (vars: string) => `Konfiguration unvollständig: ${vars}`,
      scryptFormat: "Format scrypt:N:r:p:salt:hash erwartet",
      min32: "mindestens 32 Zeichen",
    },

    feature: {
      shares: "Freigabe-Links",
      vault: "Der Tresor",
      disabled: (feature: string) =>
        `${feature} ist nicht eingerichtet: BASEROW_SHARES_TABLE_ID / BASEROW_SYSTEM_TABLE_ID fehlen. ` +
        "Setup-Skript mit --no-token erneut ausführen und die Werte in die .env übernehmen.",
    },

    /** Success messages returned by server actions */
    actions: {
      accountSaved: "Account gespeichert",
      accountCreated: "Account angelegt",
      copySuffix: "Kopie",
      copyCreated: "Kopie erstellt",
      archived: (n: number) => `${n} archiviert`,
      restored: (n: number) => `${n} wiederhergestellt`,
      accountsDeleted: (n: number) => (n === 1 ? "Account gelöscht" : `${n} Accounts gelöscht`),
      accountsUpdated: (n: number) => `${n} Accounts aktualisiert`,
      personSaved: "Person gespeichert",
      personCreated: "Person angelegt",
      personDeleted: "Person gelöscht – zugeordnete Accounts sind jetzt ohne Inhaber",
      categorySaved: "Kategorie gespeichert",
      categoryCreated: "Kategorie angelegt",
      categoryDeleted: "Kategorie gelöscht",
      providerSaved: "Anbieter gespeichert",
      providerCreated: "Anbieter angelegt",
      providerDeleted: "Anbieter gelöscht",
      imported: (accounts: number, providers: number) => `${accounts} Accounts und ${providers} Anbieter importiert`,
      shareCreated: "Freigabe-Link erstellt",
      sharesRevoked: (n: number) => (n === 1 ? "Freigabe widerrufen" : `${n} Freigaben widerrufen`),
      sharesPurged: (n: number) => `${n} bereinigt`,
      vaultCreated: "Tresor eingerichtet",
      vaultUpdated: "Tresor aktualisiert",
      secretSaved: "Zugangsdaten verschlüsselt gespeichert",
    },
  },
  en: {
    notSignedIn: "Not signed in. Please sign in again.",
    invalidInput: (details: string) => `Invalid input: ${details}`,
    unknown: "Unknown error",
    generic: "Error",
    unexpectedLoad: "Unexpected error while loading.",
    checkMarkedFields: "Please check the highlighted fields.",
    checkInput: "Please check your input.",
    accountNotFound: "Account not found",
    noChangeSelected: "No change selected",
    categoryExists: "Category already exists",

    validation: {
      invalid: "Invalid value",
      tooLong: (max: number) => `at most ${max} characters`,
      nameRequired: "Please enter a name",
      nameTaken: "Name already taken",
      invalidUrl: "Not a valid URL",
      invalidEmail: "Not a valid email address",
      invalidEmails: "At least one email address is invalid",
      invalidPhone: "Invalid phone number",
      nothingSelected: "Nothing selected",
      tooMany: (max: number) => `At most ${max} entries at once`,
      invalidCiphertext: "Invalid ciphertext",
    },

    image: {
      tooLarge: "Image is larger than 5 MB",
      wrongType: "Only PNG, JPG, WebP, GIF or SVG allowed",
      uploadFailed: "Image upload to Baserow failed. Alternatively, upload the image directly in Baserow.",
    },

    login: {
      notConfigured: (vars: string) => `Login not configured: ${vars} missing/invalid.`,
      tooManyAttempts: (minutes: number) => `Too many failed attempts. Please try again in ${minutes} min.`,
      inProgress: "Sign-in already in progress – please wait a moment.",
      invalidCredentials: "Incorrect username or password.",
    },

    vault: {
      alreadyExists: "A vault already exists.",
      missing: "No vault exists.",
      mismatch: "Vault does not match.",
    },

    baserow: {
      unreachable: "Baserow is not reachable. Is the container running and is BASEROW_URL correct?",
      unauthorized: "Baserow rejects the API token (invalid or missing permissions).",
      notFound: "Record or table not found in Baserow (check the table IDs).",
      rejected: (detail: string) => `Baserow rejected the input: ${detail}`,
      other: (status: number, code: string) => `Baserow error (${status}${code ? ", " + code : ""}).`,
    },

    config: {
      incomplete: (vars: string) => `Configuration incomplete: ${vars}`,
      scryptFormat: "Expected format scrypt:N:r:p:salt:hash",
      min32: "at least 32 characters",
    },

    feature: {
      shares: "Share links",
      vault: "The vault",
      disabled: (feature: string) =>
        `${feature} is not set up: BASEROW_SHARES_TABLE_ID / BASEROW_SYSTEM_TABLE_ID are missing. ` +
        "Run the setup script again with --no-token and copy the values into the .env file.",
    },

    actions: {
      accountSaved: "Account saved",
      accountCreated: "Account created",
      copySuffix: "copy",
      copyCreated: "Copy created",
      archived: (n: number) => `${n} archived`,
      restored: (n: number) => `${n} restored`,
      accountsDeleted: (n: number) => (n === 1 ? "Account deleted" : `${n} accounts deleted`),
      accountsUpdated: (n: number) => `${n} ${n === 1 ? "account" : "accounts"} updated`,
      personSaved: "Person saved",
      personCreated: "Person created",
      personDeleted: "Person deleted – their accounts now have no owner",
      categorySaved: "Category saved",
      categoryCreated: "Category created",
      categoryDeleted: "Category deleted",
      providerSaved: "Provider saved",
      providerCreated: "Provider created",
      providerDeleted: "Provider deleted",
      imported: (accounts: number, providers: number) =>
        `${accounts} ${accounts === 1 ? "account" : "accounts"} and ${providers} ${providers === 1 ? "provider" : "providers"} imported`,
      shareCreated: "Share link created",
      sharesRevoked: (n: number) => (n === 1 ? "Share revoked" : `${n} shares revoked`),
      sharesPurged: (n: number) => `${n} cleaned up`,
      vaultCreated: "Vault set up",
      vaultUpdated: "Vault updated",
      secretSaved: "Credentials saved encrypted",
    },
  },
});
