# Contributing

Thanks for your interest in improving Family Account Manager. Bug reports, translations and pull requests are welcome.
For security issues, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Development setup

Requirements: Node.js ≥ 20. No real Baserow instance is needed – the repository ships a mock Baserow server.

```bash
npm install
npm run dev:mock                                   # mock Baserow on :8099 (admin@example.com / admin)
BASEROW_URL=http://localhost:8099 BASEROW_ADMIN_EMAIL=admin@example.com BASEROW_ADMIN_PASSWORD=admin \
  node scripts/setup-baserow.mjs --write-env .env.local
node scripts/hash-password.mjs                     # add the values to .env.local
npm run dev:seed                                   # sample data
npm run dev                                        # http://localhost:3000
```

Add `--lang en` to the `setup-baserow.mjs` call to develop against the English schema.

## Translations

The UI ships in English and German, using typed dictionaries instead of an i18n library.
How to add or change texts – and how to add a new language – is described in [src/lib/i18n/README.md](src/lib/i18n/README.md).

- Every new UI text needs both an English and a German entry; the type check fails if one is missing.
- Baserow table and field names live in [`schema/baserow-schema.json`](schema/baserow-schema.json) (`name` = German, `name_en` = English).

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep changes focused; one topic per pull request.
3. Before opening the pull request, make sure these pass:

   ```bash
   npm run lint
   npm run typecheck
   npm run build
   ```

4. For schema changes, update `schema/baserow-schema.json` in both languages and test `setup-baserow.mjs --no-token` against an existing database.
5. Add an entry to [CHANGELOG.md](CHANGELOG.md).

## Conventions

- Code comments, commit messages and pull request descriptions in **English**.
- Commit messages in the imperative mood, e.g. `Add share link expiry presets`.
- Never commit `.env` files, tokens or real account data.
