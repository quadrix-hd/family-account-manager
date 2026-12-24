import { defineMessages } from "../define";

/** Share links overview (/shares). */
export const shares = defineMessages({
  de: {
    title: "Freigaben",
    notSetUpTitle: "Noch nicht eingerichtet",
    notSetUpDescription:
      "Setup-Skript mit --no-token erneut ausführen und BASEROW_SHARES_TABLE_ID sowie BASEROW_SYSTEM_TABLE_ID in die .env eintragen.",
    summary: (active: number) => `${active} aktive Links · Inhalte sind Ende-zu-Ende-verschlüsselt, hier siehst du nur Metadaten.`,
    status: { revoked: "Widerrufen", active: "Aktiv", used: "Verbraucht", expired: "Abgelaufen", inactive: "Inaktiv" },
    done: "Erledigt",
    filterActive: "Aktiv",
    filterAll: (n: number) => `Alle (${n})`,
    purge: "Abgelaufene bereinigen",
    emptyAll: "Noch keine Freigaben",
    emptyActive: "Keine aktiven Freigaben",
    emptyDescription: "Links erstellst du auf der Detailseite eines Accounts über „Teilen“.",
    colAccount: "Account",
    colStatus: "Status",
    colViews: "Aufrufe",
    colExpires: "Läuft ab",
    colCreated: "Erstellt",
    withPassphrase: "mit Passphrase",
    lastViewed: (ago: string) => `zuletzt ${ago}`,
    revoke: "Widerrufen",
    footnote:
      "Den Link selbst kann die App nicht erneut anzeigen – der Schlüssel existiert nur im Link. Nach Ablauf oder Widerruf wird der Chiffretext gelöscht.",
  },
  en: {
    title: "Shares",
    notSetUpTitle: "Not set up yet",
    notSetUpDescription:
      "Run the setup script again with --no-token and add BASEROW_SHARES_TABLE_ID and BASEROW_SYSTEM_TABLE_ID to your .env.",
    summary: (active: number) => `${active} active links · contents are end-to-end encrypted, you only see metadata here.`,
    status: { revoked: "Revoked", active: "Active", used: "Used up", expired: "Expired", inactive: "Inactive" },
    done: "Done",
    filterActive: "Active",
    filterAll: (n: number) => `All (${n})`,
    purge: "Clean up expired",
    emptyAll: "No shares yet",
    emptyActive: "No active shares",
    emptyDescription: "Create links on an account's detail page via “Share”.",
    colAccount: "Account",
    colStatus: "Status",
    colViews: "Views",
    colExpires: "Expires",
    colCreated: "Created",
    withPassphrase: "with passphrase",
    lastViewed: (ago: string) => `last ${ago}`,
    revoke: "Revoke",
    footnote:
      "The app cannot show the link itself again – the key only exists in the link. After expiry or revocation, the ciphertext is deleted.",
  },
});
