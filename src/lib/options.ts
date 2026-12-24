/**
 * Language-neutral keys of the select options (see schema/baserow-schema.json).
 * The app works with these keys only; the Baserow value (German or English) is mapped
 * in the repository layer, and the UI shows the label from the i18n dictionary.
 */
export const PASSWORD_STATUS = ["known", "unknown", "reset", "manager", "vault"] as const;
export const TWO_FACTOR_STATUS = ["active", "inactive", "unknown"] as const;
export const ACCOUNT_STATUS = ["active", "inactive", "locked", "unknown", "review"] as const;

export type PasswordStatus = (typeof PASSWORD_STATUS)[number];
export type TwoFactorStatus = (typeof TWO_FACTOR_STATUS)[number];
export type AccountStatus = (typeof ACCOUNT_STATUS)[number];

export type SelectField = "passwordStatus" | "twoFactorStatus" | "accountStatus";
