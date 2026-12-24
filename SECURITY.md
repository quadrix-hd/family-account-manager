# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Report vulnerabilities confidentially via
[GitHub Security Advisories](https://github.com/quadrix-hd/family-account-manager/security/advisories/new).

Helpful details: affected version, steps to reproduce, potential impact.
You will usually receive a response within a few days.

## Supported versions

Security fixes are provided for the latest version (`main`).

## Security model (summary)

- Passwords, 2FA secrets and secret notes are encrypted **in the browser** (Argon2id + AES-256-GCM). The server and Baserow store only ciphertext.
- The key of a share link exists only in the URL fragment (`#…`) and is never sent to the server.
- Metadata (account names, email addresses, people, notes outside the vault) is stored **unencrypted** in Baserow – protect Baserow, backups and the API token accordingly.
- Whoever controls the server can tamper with the JavaScript it serves. The vault protects against database and backup leaks, not against a compromised server.

In detail: [docs/05-architecture-security.md](docs/05-architecture-security.md)
