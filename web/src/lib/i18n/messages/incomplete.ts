import { defineMessages } from "../define";

/** "Incomplete accounts" page and the labels of the completeness checks. */
export const incomplete = defineMessages({
  de: {
    issues: {
      login: "Login fehlt (E-Mail oder Benutzername)",
      password: "Passwortstatus unbekannt",
      owner: "Account-Inhaber unbekannt",
      recovery: "Recovery-Informationen fehlen",
      loginUrl: "Login-URL fehlt",
    },
    title: "Unvollständige Accounts",
    description: "Automatisch erkannte Lücken in der Dokumentation – die mit den meisten fehlenden Infos zuerst.",
    allCompleteTitle: "Alles vollständig!",
    allCompleteDescription: "Für alle aktiven Accounts sind die wichtigen Informationen hinterlegt.",
    personFilter: "Person:",
    noResultsTitle: "Keine Treffer",
    noResultsDescription: "Für diese Auswahl ist alles vollständig.",
    noPerson: "Ohne Person",
    fillIn: "Ergänzen",
  },
  en: {
    issues: {
      login: "Login missing (email or username)",
      password: "Password status unknown",
      owner: "Account owner unknown",
      recovery: "Recovery information missing",
      loginUrl: "Login URL missing",
    },
    title: "Incomplete accounts",
    description: "Automatically detected gaps in the documentation – the ones with the most missing information first.",
    allCompleteTitle: "Everything's complete!",
    allCompleteDescription: "All active accounts have the important information on file.",
    personFilter: "Person:",
    noResultsTitle: "No results",
    noResultsDescription: "Everything is complete for this selection.",
    noPerson: "No person",
    fillIn: "Complete",
  },
});
