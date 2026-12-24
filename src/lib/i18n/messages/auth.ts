import { defineMessages } from "../define";

/** Login page. */
export const auth = defineMessages({
  de: {
    title: "Anmelden",
    subtitle: "Melde dich an, um fortzufahren",
    username: "Benutzername",
    password: "Passwort",
    submit: "Anmelden",
    notConfigured: "Login ist noch nicht eingerichtet.",
    setupSet: "Setze ",
    setupAnd: " und ",
    setupIn: " in der .env. Erzeugen mit:",
    footer: "Privat · Selfhosted · Keine Passwörter gespeichert",
  },
  en: {
    title: "Sign in",
    subtitle: "Sign in to continue",
    username: "Username",
    password: "Password",
    submit: "Sign in",
    notConfigured: "Login hasn't been set up yet.",
    setupSet: "Set ",
    setupAnd: " and ",
    setupIn: " in the .env file. Generate them with:",
    footer: "Private · Self-hosted · No passwords stored",
  },
});
