import { defineMessages } from "../define";

/** Command palette and the global search API. */
export const search = defineMessages({
  de: {
    title: "Suche",
    placeholder: "Accounts, Personen, E-Mails, Kundennummern suchen…",
    noResults: (q: string) => `Keine Treffer für „${q}“`,
    actions: "Aktionen",
    navigation: "Navigation",
    newAccount: "Neuen Account erstellen",
    newPerson: "Neues Familienmitglied",
    incompleteAccounts: "Unvollständige Accounts",
    groups: { accounts: "Accounts", persons: "Familienmitglieder", providers: "Anbieter", categories: "Kategorien" },
    hintNavigate: "navigieren",
    hintOpen: "öffnen",
    allResults: "Alle Treffer in der Account-Liste →",
    archived: "archiviert",
    accountCount: (n: number) => `${n} Accounts`,
    error: "Fehler",
  },
  en: {
    title: "Search",
    placeholder: "Search accounts, people, emails, customer numbers…",
    noResults: (q: string) => `No results for “${q}”`,
    actions: "Actions",
    navigation: "Navigation",
    newAccount: "Create new account",
    newPerson: "New family member",
    incompleteAccounts: "Incomplete accounts",
    groups: { accounts: "Accounts", persons: "Family members", providers: "Providers", categories: "Categories" },
    hintNavigate: "navigate",
    hintOpen: "open",
    allResults: "All results in the account list →",
    archived: "archived",
    accountCount: (n: number) => `${n} ${n === 1 ? "account" : "accounts"}`,
    error: "Error",
  },
});
