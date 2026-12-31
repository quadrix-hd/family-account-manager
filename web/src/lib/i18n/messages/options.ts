import { defineMessages } from "../define";

/** Labels for the language-neutral select option keys (src/lib/options.ts). */
export const options = defineMessages({
  de: {
    passwordStatus: { known: "Bekannt", unknown: "Unbekannt", reset: "Muss zurückgesetzt werden", manager: "Im Passwortmanager gespeichert", vault: "Im Tresor gespeichert" },
    passwordStatusShort: { known: "Bekannt", unknown: "Unbekannt", reset: "Zurücksetzen", manager: "Passwortmanager", vault: "Tresor" },
    twoFactorStatus: { active: "Aktiv", inactive: "Inaktiv", unknown: "Unbekannt" },
    accountStatus: { active: "Aktiv", inactive: "Inaktiv", locked: "Gesperrt", unknown: "Unbekannt", review: "Wird überprüft" },
  },
  en: {
    passwordStatus: { known: "Known", unknown: "Unknown", reset: "Needs reset", manager: "Stored in password manager", vault: "Stored in vault" },
    passwordStatusShort: { known: "Known", unknown: "Unknown", reset: "Reset", manager: "Password manager", vault: "Vault" },
    twoFactorStatus: { active: "Active", inactive: "Inactive", unknown: "Unknown" },
    accountStatus: { active: "Active", inactive: "Inactive", locked: "Locked", unknown: "Unknown", review: "Under review" },
  },
});
