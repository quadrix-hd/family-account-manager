import { defineMessages } from "../define";

/** First-run setup wizard (/setup). */
export const setup = defineMessages({
  de: {
    metaTitle: "Einrichtung",
    stepOf: (n: number, total: number) => `Schritt ${n} von ${total}`,
    steps: { welcome: "Willkommen", admin: "Administrator", instance: "Instanz", data: "Daten", done: "Fertig" },
    next: "Weiter",
    back: "Zurück",

    welcome: {
      title: "Willkommen beim Family Account Manager",
      body: "In wenigen Schritten richtest du deine Instanz ein: ein Administrator-Konto, ein paar Grundeinstellungen und auf Wunsch deine bisherigen Daten.",
      language: "Sprache",
      points: {
        encrypted: "Alle Daten werden verschlüsselt auf deinem Server gespeichert.",
        vault: "Passwörter landen in einem Ende-zu-Ende-verschlüsselten Tresor – nur dein Browser kann sie öffnen.",
        private: "Keine Cloud, kein Tracking, keine externen Dienste.",
      },
      token: "Setup-Token",
      tokenHint: "Schützt die Einrichtung vor Fremden. Der Link mit Token wurde vom Installer ausgegeben.",
      tokenMissing: "Kein Token im Link gefunden. Du findest ihn so:",
      tokenFound: "Setup-Token aus dem Link übernommen.",
      tokenOr: "oder",
      start: "Los geht's",
    },

    admin: {
      title: "Administrator-Konto",
      description: "Mit diesem Konto meldest du dich künftig an.",
      username: "Benutzername",
      usernameHint: "Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich",
      password: "Passwort",
      passwordHint: "Mindestens 12 Zeichen – am besten eine Passphrase aus mehreren Wörtern.",
      repeat: "Passwort wiederholen",
      usernameInvalid: "Bitte 2–64 Zeichen: Buchstaben, Ziffern, . - _",
      tip: "Nicht dasselbe wie das spätere Tresor-Master-Passwort verwenden.",
    },

    instance: {
      title: "Instanz",
      description: "Lässt sich später unter Einstellungen ändern.",
      appName: "Name der App",
      appNameDefault: "Family Accounts",
      publicUrl: "Öffentliche URL",
      publicUrlHint: "Unter dieser Adresse ist die App erreichbar – wird für Freigabe-Links verwendet.",
      defaultLocale: "Standardsprache",
      defaultLocaleHint: "Für Besucher, die selbst keine Sprache gewählt haben.",
      browserLanguage: "Browsersprache",
    },

    data: {
      title: "Womit möchtest du starten?",
      description: "Du kannst später jederzeit weitere Daten importieren.",
      options: {
        empty: { title: "Leer starten", body: "Keine Kategorien, keine Daten – alles selbst anlegen." },
        defaults: { title: "Standardkategorien", body: "E-Mail, Shopping, Banking, Streaming & Co. werden angelegt." },
        migrate: { title: "Von v1 übernehmen", body: "Daten aus deiner bisherigen Baserow-Installation migrieren." },
      },
      finish: "Einrichtung abschließen",
      finishing: "Richte ein …",
      setupDoneMigrationFailed: "Das Konto ist angelegt, aber die Migration ist fehlgeschlagen. Prüfe die Angaben und versuche es erneut – oder überspringe sie und migriere später unter Einstellungen → Migration.",
      skipMigration: "Migration überspringen",
      retryMigration: "Migration erneut versuchen",
    },

    done: {
      title: "Alles bereit!",
      body: (user: string) => `Du bist als ${user} angemeldet. So geht es weiter:`,
      vault: { title: "Tresor einrichten", body: "Master-Passwort festlegen, damit du Passwörter verschlüsselt speichern kannst." },
      vaultMigrated: { title: "Tresor entsperren", body: "Dein Tresor wurde übernommen – entsperre ihn mit deinem bisherigen Master-Passwort." },
      person: { title: "Familienmitglieder anlegen", body: "Personen, denen Accounts gehören." },
      account: { title: "Ersten Account erfassen", body: "Oder viele auf einmal per CSV importieren." },
      security: { title: "Zwei-Faktor-Anmeldung aktivieren", body: "Schützt dein Admin-Konto zusätzlich." },
      open: "Zum Dashboard",
    },
  },
  en: {
    metaTitle: "Setup",
    stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
    steps: { welcome: "Welcome", admin: "Administrator", instance: "Instance", data: "Data", done: "Done" },
    next: "Next",
    back: "Back",

    welcome: {
      title: "Welcome to Family Account Manager",
      body: "Set up your instance in a few steps: an administrator account, a few basic settings and, if you like, your existing data.",
      language: "Language",
      points: {
        encrypted: "All data is stored encrypted on your own server.",
        vault: "Passwords go into an end-to-end encrypted vault – only your browser can open it.",
        private: "No cloud, no tracking, no third-party services.",
      },
      token: "Setup token",
      tokenHint: "Protects the setup from strangers. The installer printed the link with the token.",
      tokenMissing: "No token found in the link. You can find it like this:",
      tokenFound: "Setup token taken from the link.",
      tokenOr: "or",
      start: "Let's go",
    },

    admin: {
      title: "Administrator account",
      description: "You'll use this account to sign in.",
      username: "Username",
      usernameHint: "Letters, digits, dot, hyphen, underscore",
      password: "Password",
      passwordHint: "At least 12 characters – ideally a passphrase of several words.",
      repeat: "Repeat password",
      usernameInvalid: "Please use 2–64 characters: letters, digits, . - _",
      tip: "Don't reuse it as your vault master password later.",
    },

    instance: {
      title: "Instance",
      description: "You can change this later in the settings.",
      appName: "App name",
      appNameDefault: "Family Accounts",
      publicUrl: "Public URL",
      publicUrlHint: "The address the app is reachable at – used for share links.",
      defaultLocale: "Default language",
      defaultLocaleHint: "For visitors who haven't picked a language themselves.",
      browserLanguage: "Browser language",
    },

    data: {
      title: "How do you want to start?",
      description: "You can import more data at any time later.",
      options: {
        empty: { title: "Start empty", body: "No categories, no data – create everything yourself." },
        defaults: { title: "Default categories", body: "Email, shopping, banking, streaming & co. are created." },
        migrate: { title: "Migrate from v1", body: "Move your data over from your existing Baserow installation." },
      },
      finish: "Finish setup",
      finishing: "Setting up …",
      setupDoneMigrationFailed: "Your account has been created, but the migration failed. Check the details and try again – or skip it and migrate later under Settings → Migration.",
      skipMigration: "Skip migration",
      retryMigration: "Retry migration",
    },

    done: {
      title: "All set!",
      body: (user: string) => `You're signed in as ${user}. Here's what to do next:`,
      vault: { title: "Set up the vault", body: "Choose a master password so you can store passwords encrypted." },
      vaultMigrated: { title: "Unlock the vault", body: "Your vault was migrated – unlock it with your previous master password." },
      person: { title: "Add family members", body: "The people who own the accounts." },
      account: { title: "Add your first account", body: "Or import many at once from CSV." },
      security: { title: "Turn on two-factor sign-in", body: "Adds extra protection to your admin account." },
      open: "Go to dashboard",
    },
  },
});
