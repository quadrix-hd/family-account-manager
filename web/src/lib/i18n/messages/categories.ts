import { defineMessages } from "../define";

/** Categories page and category dialog. */
export const categories = defineMessages({
  de: {
    title: "Kategorien",
    description: "Gruppierung von Anbietern und Accounts",
    addButton: "Kategorie",
    emptyTitle: "Keine Kategorien",
    emptyDescription: "Lege Kategorien wie E-Mail, Shopping oder Banking an, um Anbieter und Accounts zu gruppieren.",
    addCategory: "Kategorie anlegen",
    noDescription: "Keine Beschreibung",
    editLabel: (name: string) => `${name} bearbeiten`,
    accounts: "Accounts",
    providers: "Anbieter",
    dialog: {
      editTitle: "Kategorie bearbeiten",
      newTitle: "Neue Kategorie",
      icon: "Icon",
      color: "Farbe",
      deleteLabel: "Kategorie",
      deleteDescription: "Accounts und Anbieter verlieren nur die Zuordnung.",
    },
  },
  en: {
    title: "Categories",
    description: "Grouping of providers and accounts",
    addButton: "Category",
    emptyTitle: "No categories",
    emptyDescription: "Create categories like email, shopping or banking to group providers and accounts.",
    addCategory: "Add category",
    noDescription: "No description",
    editLabel: (name: string) => `Edit ${name}`,
    accounts: "Accounts",
    providers: "Providers",
    dialog: {
      editTitle: "Edit category",
      newTitle: "New category",
      icon: "Icon",
      color: "Colour",
      deleteLabel: "category",
      deleteDescription: "Accounts and providers only lose the assignment.",
    },
  },
});
