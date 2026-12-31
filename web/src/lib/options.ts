/**
 * Language-neutral keys of the select options (same keys as the Go API, docs/dev/v2-design.md).
 * The UI shows the label from the i18n dictionary (`optionLabel`).
 */
export const PASSWORD_STATUS = ["known", "unknown", "reset", "manager", "vault"] as const;
export const TWO_FACTOR_STATUS = ["active", "inactive", "unknown"] as const;
export const ACCOUNT_STATUS = ["active", "inactive", "locked", "unknown", "review"] as const;

export type PasswordStatus = (typeof PASSWORD_STATUS)[number];
export type TwoFactorStatus = (typeof TWO_FACTOR_STATUS)[number];
export type AccountStatus = (typeof ACCOUNT_STATUS)[number];

export type SelectField = "passwordStatus" | "twoFactorStatus" | "accountStatus";
