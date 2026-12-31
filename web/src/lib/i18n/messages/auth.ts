import { defineMessages } from "../define";

/** Login page (password step + TOTP / recovery code step). */
export const auth = defineMessages({
  de: {
    title: "Anmelden",
    subtitle: "Melde dich an, um fortzufahren",
    username: "Benutzername",
    password: "Passwort",
    submit: "Anmelden",
    totp: {
      title: "Bestätigung in zwei Schritten",
      subtitle: "Gib den 6-stelligen Code aus deiner Authenticator-App ein.",
      code: "Code",
      recoverySubtitle: "Gib einen deiner Wiederherstellungscodes ein. Jeder Code funktioniert nur einmal.",
      recoveryCode: "Wiederherstellungscode",
      useRecovery: "Keinen Zugriff auf die App? Wiederherstellungscode verwenden",
      useApp: "Code aus der Authenticator-App verwenden",
      verify: "Bestätigen",
      back: "Zurück zur Anmeldung",
      expired: "Die Anmeldung ist abgelaufen – bitte erneut anmelden.",
    },
    lockoutHint: "Passwort vergessen? Auf dem Server: ",
    footer: "Privat · Selfhosted · Verschlüsselt gespeichert",
  },
  en: {
    title: "Sign in",
    subtitle: "Sign in to continue",
    username: "Username",
    password: "Password",
    submit: "Sign in",
    totp: {
      title: "Two-step verification",
      subtitle: "Enter the 6-digit code from your authenticator app.",
      code: "Code",
      recoverySubtitle: "Enter one of your recovery codes. Each code works only once.",
      recoveryCode: "Recovery code",
      useRecovery: "No access to the app? Use a recovery code",
      useApp: "Use the code from your authenticator app",
      verify: "Verify",
      back: "Back to sign-in",
      expired: "The sign-in has expired – please sign in again.",
    },
    lockoutHint: "Forgot your password? On the server: ",
    footer: "Private · Self-hosted · Encrypted at rest",
  },
});
