# Contributing

Thanks for your interest in improving Family Account Manager. Bug reports, translations and pull requests are welcome.
For security issues, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Development setup

Requirements: Go ≥ 1.24, Node.js 22, optionally Docker and `shellcheck`.

```bash
git clone https://github.com/quadrix-hd/family-account-manager.git && cd family-account-manager
make run            # builds the SPA and the binary, runs on http://127.0.0.1:3000 with ./data
```

The server prints a setup URL with a token on first start (also written to `./data/setup-token`).
Without `FAM_SECRET_KEY`, a development key is generated into `./data/secret.key`.

**Hot reload for the UI:** run the API and the Vite dev server side by side.

```bash
make web                                                            # once – go:embed needs a web build
FAM_DATA_DIR=./data FAM_TRUST_PROXY_HOPS=0 go run ./cmd/fam serve   # terminal 1: API on :3000
cd web && npm run dev                                               # terminal 2: http://localhost:5173
```

Vite proxies `/api` to `http://127.0.0.1:3000` (override with `FAM_DEV_API`).

| Make target | What it does |
|---|---|
| `make web` | Build the SPA (`web/dist`) and copy it to `internal/web/dist` for `go:embed` |
| `make build` | Build the `fam` binary (includes `make web`) |
| `make test` | `go test -race ./...` and the web type check |
| `make lint` | `gofmt`, `go vet`, ESLint, `shellcheck` |
| `make run` | Build and run locally |
| `make docker` | Build the image `family-account-manager:local` |

## Code layout

- **Go** (`cmd/`, `internal/`): standard library only – please don't add third-party modules. The API contract is in [docs/dev/v2-design.md](docs/dev/v2-design.md).
- **Web** (`web/`): Vite + React 19 + TypeScript + Tailwind. API calls go through `web/src/lib/api.ts`.
- The API returns **error codes**, never human-readable text; the UI translates them (`web/src/lib/i18n/messages/errors.ts`).
- Changes to the data model need a `schemaVersion` bump and a migration function in `internal/store`.

## Tests

- Go: unit tests next to the code (`*_test.go`), run with `go test -race ./...`. Security-relevant code (crypto, auth, CSRF, validation, store) should come with tests.
- Web: `npm run lint`, `npm run typecheck` and `npm run build` in `web/`.
- Installer: `shellcheck -s sh install.sh`. It must stay POSIX `sh`.

CI additionally runs `staticcheck`, `govulncheck` and `npm audit`.

## Translations

The UI ships in English and German, using typed dictionaries instead of an i18n library.
How to add or change texts – and how to add a new language – is described in [web/src/lib/i18n/README.md](web/src/lib/i18n/README.md).

- Every new UI text and every new error code needs both an English and a German entry; the type check fails if one is missing.
- Documentation exists in English (`docs/`, `README.md`) and German (`docs/de/`, `README.de.md`) – please update both.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep changes focused; one topic per pull request.
3. Make sure `make lint` and `make test` pass.
4. Add an entry to [CHANGELOG.md](CHANGELOG.md).

## Conventions

- Code comments, commit messages and pull request descriptions in **English**.
- Commit messages in the imperative mood, e.g. `Add share link expiry presets`.
- Never commit `.env` files, keys, `data/` or real account data.
