## What changes?

## Checklist
- [ ] Go: `gofmt -l cmd internal` is empty, `go vet ./...` and `go test -race ./...` pass
- [ ] Web: `npm run lint`, `npm run typecheck` and `npm run build` pass (in `web/`)
- [ ] New UI texts and error codes added in both languages (`web/src/lib/i18n/messages/`)
- [ ] Store changes: `schemaVersion` bumped and a migration added (`internal/store`)
- [ ] `install.sh` changes: `shellcheck -s sh install.sh` is clean
- [ ] Docs (EN + DE) and CHANGELOG updated
