# Security policy

## Reporting a vulnerability

Please **do not open a public issue**. Report vulnerabilities confidentially via
[GitHub Security Advisories](https://github.com/quadrix-hd/family-account-manager/security/advisories/new).

Helpful details: affected version, steps to reproduce, potential impact.
You will usually receive a response within a few days.

## Supported versions

| Version | Supported |
|---|---|
| 2.x (`main`) | ✓ security fixes |
| 1.x (`v1` branch, Baserow) | ✗ – please migrate ([guide](docs/07-migration-from-v1.md)) |

## Security model (summary)

- **Encryption at rest:** all data (metadata, images, sessions, audit log) is stored in one AES-256-GCM encrypted store; keys are derived with HKDF-SHA256 from `FAM_SECRET_KEY`. Keep the key separate from backups of `data/`.
- **Vault:** passwords, 2FA secrets and secret notes are additionally encrypted **in the browser** (Argon2id + AES-256-GCM). The server stores only ciphertext and never sees the master password.
- **Share links:** the key exists only in the URL fragment (`#…`) and is never sent to the server; the server stores only a hash of the link token.
- **Login:** PBKDF2-SHA256 (600 000 iterations), optional TOTP, rate limiting and lockout, server-side sessions with `HttpOnly`/`SameSite=Strict` cookies, CSRF protection, strict CSP.
- **First run:** the setup wizard requires a one-time token from `data/setup-token`.
- **Container:** distroless, non-root, read-only root file system, no capabilities. The server uses the Go standard library only.
- **Limits:** whoever controls the server persistently can tamper with the JavaScript it serves. The vault protects against data and backup leaks, not against a compromised host.

In detail: [docs/05-architecture-security.md](docs/05-architecture-security.md)
